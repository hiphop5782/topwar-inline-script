package com.hacademy.datahub.service;

import static org.assertj.core.api.Assertions.*;
import java.io.IOException;
import java.nio.file.Path;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.storage.*;
import com.hacademy.datahub.service.FullScanDispatchService.*;
import tools.jackson.databind.ObjectMapper;

class FullScanDispatchServiceTest {
    @TempDir Path directory;
    ObjectMapper mapper = new ObjectMapper();
    MutableClock clock = new MutableClock();
    DataHubProperties properties;
    AtomicJsonStorage storage;
    SeasonalServerListService lists;
    FullScanDispatchService service;

    @BeforeEach void setup() throws Exception {
        properties = new DataHubProperties();
        properties.getStorage().setRoot(directory);
        StorageLayout layout = new StorageLayout(properties); layout.initialize();
        storage = new AtomicJsonStorage(mapper, layout);
        lists = new SeasonalServerListService(storage, new DirtyRegistry(storage, mapper), mapper);
        targets(1,2,3); service = restart();
    }
    FullScanDispatchService restart() throws IOException {
        var next = new FullScanDispatchService(properties, storage, lists, mapper, clock);
        next.load(); return next;
    }
    void targets(long... ids) throws IOException {
        var json = mapper.createObjectNode(); var array = json.putArray("allServers");
        for(long id:ids) array.add(id);
        storage.writeData(SeasonalServerListService.CURRENT_PATH, json);
    }
    WorkRequest claim(String worker, int count) { return new WorkRequest(worker,count,null,null,null,null); }
    WorkRequest report(String worker, WorkResponse lease, List<Long> done, List<Long> failed) {
        return new WorkRequest(worker,1,lease.cycle(),lease.leaseToken(),done,failed);
    }

    @Test void continuesNextCycleWhileAnotherWorkerStillOwnsTheTail() throws Exception {
        targets(1,2);
        var a=service.work("scanner","a",claim("a",1));
        var b=service.work("scanner","b",claim("b",1));
        var next=service.work("scanner","a-done",report("a",a,a.serverIds(),List.of()));
        assertThat(next.cycle()).isEqualTo(2);
        assertThat(next.serverIds()).containsExactly(1L);
        assertThat(next.serverIds()).doesNotContainAnyElementsOf(b.serverIds());
        assertThat(service.heartbeat("scanner","hb",new LeaseRequest("b",b.cycle(),b.leaseToken())).cycle()).isEqualTo(1);
        assertThatCode(()->service.work("scanner","b-done",report("b",b,b.serverIds(),List.of()))).doesNotThrowAnyException();
    }
    @Test void rolloverRemainsBoundedToTwoUnfinishedCycles() throws Exception {
        targets(1,2);
        var a=service.work("scanner","a",claim("a",1));
        service.work("scanner","b",claim("b",1));
        var second=service.work("scanner","a-done",report("a",a,a.serverIds(),List.of()));
        var waiting=service.work("scanner","a-second",report("a",second,second.serverIds(),List.of()));
        assertThat(waiting.status()).isEqualTo("WAITING");
        assertThat(service.status().cycle()).isEqualTo(2);
    }
    @Test void consecutiveCompleteCyclesContinueWithoutManualReset() throws Exception {
        targets(1);
        var lease=service.work("scanner","start",claim("a",1));
        for(int i=0;i<6;i++) {
            lease=service.work("scanner","done-"+i,report("a",lease,lease.serverIds(),List.of()));
            assertThat(lease.status()).isEqualTo("ASSIGNED");
        }
        assertThat(lease.cycle()).isEqualTo(7);
    }
    @Test void pureWaitingPollWithSameRequestIdRechecksAvailableJobs() throws Exception {
        properties.getFullScanDispatch().setRepeat(false); targets(1);
        var a=service.work("scanner","a",claim("a",1));
        assertThat(service.work("scanner","wait",claim("b",1)).status()).isEqualTo("WAITING");
        service.release("scanner","release",new LeaseRequest("a",a.cycle(),a.leaseToken()));
        assertThat(service.work("scanner","wait",claim("b",1)).serverIds()).containsExactly(1L);
    }
    @Test void reportReplaysDoNotRepeatCompletionOrAllocationAfterRestart() throws Exception {
        targets(1);
        var a=service.work("scanner","a",claim("a",1));
        var request=report("a",a,a.serverIds(),List.of());
        var next=service.work("scanner","done",request);
        service=restart();
        assertThat(service.work("scanner","done",request)).isEqualTo(next);
        assertThat(service.status().cycle()).isEqualTo(2);
    }
    @Test void repeatFalseStillWaitsForFullCompletionAndStops() throws Exception {
        properties.getFullScanDispatch().setRepeat(false); targets(1,2);
        var a=service.work("scanner","a",claim("a",2));
        var done=service.work("scanner","done",report("a",a,a.serverIds(),List.of()));
        assertThat(done.status()).isEqualTo("COMPLETE"); assertThat(done.cycle()).isEqualTo(1);
    }
    @Test void failedServersRemainPendingAndRespectRetryDelay() throws Exception {
        targets(1);
        var a=service.work("scanner","a",claim("a",1));
        assertThat(service.work("scanner","failed",report("a",a,List.of(),a.serverIds())).status()).isEqualTo("WAITING");
        assertThat(service.status().completedServers()).isZero();
        assertThat(service.work("scanner","poll",claim("a",1)).status()).isEqualTo("WAITING");
        clock.advance(6);
        var retry=service.work("scanner","poll",claim("a",1));
        assertThat(retry.serverIds()).containsExactly(1L); assertThat(retry.cycle()).isEqualTo(1);
    }
    @Test void simultaneousWorkersDoNotReceiveTheSameServer() throws Exception {
        targets(1,2,3,4,5,6,7,8,9,10);
        try(var pool=Executors.newFixedThreadPool(5)) {
            var tasks=new ArrayList<Callable<WorkResponse>>();
            for(int i=0;i<5;i++) {final int n=i;tasks.add(()->service.work("scanner","r"+n,claim("w"+n,2)));}
            var received=new ArrayList<Long>();
            for(var future:pool.invokeAll(tasks)) received.addAll(future.get().serverIds());
            assertThat(received).hasSize(10).doesNotHaveDuplicates();
        }
    }
    @Test void expiredLeaseIsReassignedAndLateReportRejected() throws Exception {
        targets(1);
        var a=service.work("scanner","a",claim("a",1)); clock.advance(601);
        var b=service.work("scanner","b",claim("b",1));
        assertThat(b.serverIds()).containsExactly(1L);
        assertThatThrownBy(()->service.work("scanner","late",report("a",a,a.serverIds(),List.of())))
            .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
    }
    @Test void nextCycleReadsTheUpdatedAllServersList() throws Exception {
        targets(1,2);
        var a=service.work("scanner","a",claim("a",1));
        var b=service.work("scanner","b",claim("b",1));
        targets(2,3,4);
        var next=service.work("scanner","a-done",report("a",a,a.serverIds(),List.of()));
        assertThat(next.serverIds()).containsExactly(3L);
        assertThat(service.heartbeat("scanner","hb",new LeaseRequest("b",b.cycle(),b.leaseToken())).cycle()).isEqualTo(1);
    }
    @Test void fullScanAlwaysUsesAllServersNotQuickRewardFilters() throws Exception {
        targets(1,2,3,4);
        var compact=mapper.createObjectNode(); compact.putArray("mapServerIds").add(1).add(2).add(3).add(4);
        compact.putObject("seasons").putObject("season5").putObject("groups").putArray("normal").add(2);
        storage.writeData(SeasonalServerListService.COMPACT_PATH,compact);
        assertThat(service.work("scanner","full",claim("full",10)).serverIds()).containsExactly(1L,2L,3L,4L);
    }
    @Test void migratesLegacyStateAndPreservesLeaseCompletionAndBackup() throws Exception {
        var legacy=new State(); legacy.schemaVersion=1; legacy.cycle=7;
        var done=new Job(); done.completed=true; legacy.jobs.put("1",done);
        var job=new Job(); job.leaseToken="old-token"; legacy.jobs.put("2",job);
        var lease=new Lease(); lease.scannerId="scanner";lease.workerId="a";lease.token="old-token";
        lease.cycle=7;lease.expiresAt=clock.millis()+600000;lease.serverIds.add(2L);legacy.leases.put(lease.token,lease);
        storage.writeRuntime("full-scan-dispatch.json",mapper.valueToTree(legacy));
        service=restart();
        assertThat(service.status().completedServers()).isEqualTo(1);
        assertThat(service.heartbeat("scanner","hb",new LeaseRequest("a",7L,"old-token")).cycle()).isEqualTo(7);
        assertThat(storage.readRuntime("full-scan-dispatch-v1-backup.json").orElseThrow().path("schemaVersion").asInt()).isEqualTo(1);
        assertThat(storage.readRuntime("full-scan-dispatch.json").orElseThrow().path("jobs").has("7:2")).isTrue();
        var next=service.work("scanner","finish",new WorkRequest("a",1,7L,"old-token",List.of(2L),List.of()));
        assertThat(next.cycle()).isEqualTo(8);
        service=restart(); assertThat(service.status().cycle()).isEqualTo(8);
    }
    @Test void migrationRejectsInvalidJobKeysWithoutResettingTheSavedFile() throws Exception {
        var legacy=new State();legacy.schemaVersion=1;legacy.cycle=1;legacy.jobs.put("invalid",new Job());
        var saved=mapper.valueToTree(legacy);storage.writeRuntime("full-scan-dispatch.json",saved);
        assertThatThrownBy(()->restart()).isInstanceOf(IOException.class);
        assertThat(storage.readRuntime("full-scan-dispatch.json").orElseThrow().toString()).isEqualTo(saved.toString());
    }
    @Test void requestIdCannotBeReusedForAnotherWorker() throws Exception {
        service.work("scanner","request",claim("a",1));
        assertThatThrownBy(()->service.work("scanner","request",claim("b",1)))
            .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
    }
    static class MutableClock extends Clock {
        Instant now=Instant.parse("2026-12-01T00:00:00Z");
        void advance(long seconds){now=now.plusSeconds(seconds);}
        public ZoneId getZone(){return ZoneOffset.UTC;}
        public Clock withZone(ZoneId zone){return this;}
        public Instant instant(){return now;}
    }
}
