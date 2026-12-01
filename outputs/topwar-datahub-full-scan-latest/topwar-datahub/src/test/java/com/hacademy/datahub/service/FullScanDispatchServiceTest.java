package com.hacademy.datahub.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.service.FullScanDispatchService.LeaseRequest;
import com.hacademy.datahub.service.FullScanDispatchService.WorkRequest;
import com.hacademy.datahub.service.FullScanDispatchService.WorkResponse;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.storage.StorageLayout;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class FullScanDispatchServiceTest {
    @TempDir Path directory;
    final ObjectMapper mapper = new ObjectMapper();
    final MutableClock clock = new MutableClock();
    DataHubProperties properties;
    AtomicJsonStorage storage;
    SeasonalServerListService lists;
    FullScanDispatchService service;

    @BeforeEach
    void setup() throws Exception {
        properties = new DataHubProperties();
        properties.getStorage().setRoot(directory);
        StorageLayout layout = new StorageLayout(properties);
        layout.initialize();
        storage = new AtomicJsonStorage(mapper, layout);
        lists = new SeasonalServerListService(storage, new DirtyRegistry(storage, mapper), mapper);
        targets(1, 2, 3, 4, 5);
        service = createService();
    }

    FullScanDispatchService createService() throws IOException {
        var created = new FullScanDispatchService(properties, storage, lists, mapper, clock);
        created.load();
        return created;
    }

    void targets(long... ids) throws IOException {
        var root = mapper.createObjectNode();
        var array = root.putArray("allServers");
        for (long id : ids) array.add(id);
        storage.writeData(SeasonalServerListService.CURRENT_PATH, root);
    }

    WorkRequest claim(String worker, int count) { return new WorkRequest(worker, count, null, null, null, null); }

    @Test
    void fullScanUsesAllServersAndPreservesTheCorrectedQuickRewardSeasonFilter() throws Exception {
        targets(1, 2, 3, 4);
        var compact = mapper.createObjectNode();
        compact.putArray("mapServerIds").add(1).add(2).add(3).add(4);
        var seasons = compact.putObject("seasons");
        seasons.putObject("season5").putObject("groups").putArray("normal").add(2);
        seasons.putObject("champion").putObject("groups").putArray("normal").add(3);
        seasons.putObject("season1").putObject("groups").putArray("normal").add(1).add(4);
        storage.writeData(SeasonalServerListService.COMPACT_PATH, compact);
        assertThat(lists.readQuickRewardServerIds()).containsExactly(2L, 3L);
        assertThat(lists.readFullScanServerIds()).containsExactly(1L, 2L, 3L, 4L);
        assertThat(service.work("scanner", "all", claim("worker", 10)).serverIds()).containsExactly(1L, 2L, 3L, 4L);
    }

    @Test
    void correctedQuickRewardQueueKeepsOlderLeasesValidAndDoesNotShareFullScanState() throws Exception {
        targets(1, 2, 3);
        var compact = mapper.createObjectNode();
        compact.putArray("mapServerIds").add(1).add(2);
        compact.putObject("seasons").putObject("season5").putObject("groups").putArray("normal").add(1).add(2);
        storage.writeData(SeasonalServerListService.COMPACT_PATH, compact);
        var quick = new QuickRewardDispatchService(properties, storage, lists, mapper, clock);
        quick.load();
        var a = quick.work("scanner", "a", new QuickRewardDispatchService.WorkRequest("quick-a", 1, null, null, null, null));
        var b = quick.work("scanner", "b", new QuickRewardDispatchService.WorkRequest("quick-b", 1, null, null, null, null));
        var next = quick.work("scanner", "a-done", new QuickRewardDispatchService.WorkRequest("quick-a", 1,
                a.cycle(), a.leaseToken(), a.serverIds(), List.of()));
        assertThat(next.serverIds()).doesNotContainAnyElementsOf(b.serverIds());
        assertThat(quick.status().cycle()).isEqualTo(2);
        assertThat(quick.heartbeat("scanner", "heartbeat", new QuickRewardDispatchService.LeaseRequest("quick-b",
                b.cycle(), b.leaseToken())).cycle()).isEqualTo(b.cycle());
        assertThat(service.status().cycle()).isZero();
        assertThat(service.work("scanner", "full", claim("full-worker", 10)).serverIds()).containsExactly(1L, 2L, 3L);
        assertThat(service.status().cycle()).isEqualTo(1);
    }
    WorkRequest report(String worker, WorkResponse lease, List<Long> done, List<Long> failed) {
        return new WorkRequest(worker, 2, lease.cycle(), lease.leaseToken(), done, failed);
    }

    @Test
    void simultaneousWorkersNeverReceiveTheSameServer() throws Exception {
        targets(1, 2, 3, 4, 5, 6, 7, 8, 9, 10);
        try (var executor = Executors.newFixedThreadPool(5)) {
            List<Callable<WorkResponse>> tasks = new ArrayList<>();
            for (int i = 0; i < 5; i++) {
                String worker = "worker-" + i;
                tasks.add(() -> service.work("scanner", worker, claim(worker, 2)));
            }
            var unique = new HashSet<Long>();
            for (var future : executor.invokeAll(tasks)) {
                var response = future.get();
                assertThat(response.serverIds()).hasSize(2);
                for (long id : response.serverIds()) assertThat(unique.add(id)).isTrue();
            }
            assertThat(unique).hasSize(10);
            assertThat(service.status().activeWorkers()).isEqualTo(5);
        }
    }

    @Test
    void repeatedRequestReturnsTheSameResponseEvenAfterRestart() throws Exception {
        var first = service.work("scanner", "request-1", claim("worker", 2));
        assertThat(service.work("scanner", "request-1", claim("worker", 2))).isEqualTo(first);
        service = createService();
        assertThat(service.work("scanner", "request-1", claim("worker", 2))).isEqualTo(first);
        assertThat(service.work("scanner", "request-2", claim("worker", 4)).leaseToken()).isEqualTo(first.leaseToken());
        assertThat(service.status().reservedServers()).isEqualTo(2);
    }

    @Test
    void sameRequestIdCannotBeReusedWithDifferentPayload() throws Exception {
        service.work("scanner", "same", claim("worker", 2));
        assertThatThrownBy(() -> service.work("scanner", "same", claim("worker", 3)))
                .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
    }

    @Test
    void scannerIdsContainingColonsDoNotShareRequestReceipts() throws Exception {
        var first = service.work("a:b", "c", claim("worker", 1));
        var second = service.work("a", "b:c", claim("worker", 1));
        assertThat(second.serverIds()).doesNotContainAnyElementsOf(first.serverIds());
    }

    @Test
    void loweringBatchMaximumDoesNotInvalidateAlreadyAssignedCompletionReports() throws Exception {
        var lease = service.work("scanner", "claim", claim("worker", 5));
        properties.getFullScanDispatch().setMaximumBatchSize(2);
        properties.getFullScanDispatch().setBatchSize(2);
        var next = service.work("scanner", "done", report("worker", lease, lease.serverIds(), List.of()));
        assertThat(next.cycle()).isEqualTo(2);
        assertThat(next.serverIds()).hasSize(2);
    }

    @Test
    void providedYamlFilesIncludeDispatchSettingsWithoutDuplicateRoots() {
        for (String file : List.of("application.yml", "application-example.yml")) {
            var yaml = new org.springframework.beans.factory.config.YamlPropertiesFactoryBean();
            yaml.setResources(new org.springframework.core.io.FileSystemResource("src/main/resources/" + file));
            var values = yaml.getObject();
            assertThat(values.getProperty("topwar.full-scan-dispatch.batch-size")).isEqualTo("3");
            assertThat(values.getProperty("topwar.full-scan-dispatch.repeat")).isEqualTo("true");
        }
    }

    @Test
    void expiredLeaseReassignsOnlyUnfinishedServersAndRejectsLateReports() throws Exception {
        var first = service.work("scanner", "first", claim("worker-1", 2));
        service.work("scanner", "partial", report("worker-1", first, List.of(1L), List.of()));
        clock.advance(601);
        var reassigned = service.work("scanner", "other", claim("worker-2", 2));
        assertThat(reassigned.serverIds()).containsExactly(2L, 3L);
        assertThatThrownBy(() -> service.work("scanner", "late", report("worker-1", first, List.of(2L), List.of())))
                .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
        assertThat(service.status().completedServers()).isEqualTo(1);
    }

    @Test
    void lastWorkerControlsRoundCompletionAndNewListAppliesToTheNextRound() throws Exception {
        targets(1, 2);
        var first = service.work("scanner", "a", claim("worker-1", 1));
        var second = service.work("scanner", "b", claim("worker-2", 1));
        var waiting = service.work("scanner", "a-done", report("worker-1", first, List.of(1L), List.of()));
        assertThat(waiting.status()).isEqualTo("WAITING");
        assertThat(waiting.cycle()).isEqualTo(1);
        targets(3, 4);
        var next = service.work("scanner", "b-done", report("worker-2", second, List.of(2L), List.of()));
        assertThat(next.cycle()).isEqualTo(2);
        assertThat(next.serverIds()).containsExactly(3L, 4L);
        assertThat(service.work("scanner", "b-done", report("worker-2", second, List.of(2L), List.of())))
                .isEqualTo(next);
        assertThat(service.status().cycle()).isEqualTo(2);
    }

    @Test
    void noRepeatStopsAtCompleteAndZeroRewardCompletionNeedsNoRewardRows() throws Exception {
        targets(1);
        properties.getFullScanDispatch().setRepeat(false);
        var first = service.work("scanner", "a", claim("worker", 1));
        var done = service.work("scanner", "done", report("worker", first, List.of(1L), List.of()));
        assertThat(done.status()).isEqualTo("COMPLETE");
        assertThat(done.cycle()).isEqualTo(1);
        assertThat(service.status().completedServers()).isEqualTo(1);
    }

    @Test
    void heartbeatExtendsLeaseAndReleaseReturnsRemainingWork() throws Exception {
        var lease = service.work("scanner", "claim", claim("worker", 2));
        clock.advance(100);
        var request = new LeaseRequest("worker", lease.cycle(), lease.leaseToken());
        var renewed = service.heartbeat("scanner", "heartbeat", request);
        clock.advance(100);
        assertThat(service.status().reservedServers()).isEqualTo(2);
        assertThat(renewed.expiresAt()).isAfter(lease.expiresAt());
        service.release("scanner", "release", request);
        assertThat(service.release("scanner", "release", request).status()).isEqualTo("RELEASED");
        assertThat(service.work("scanner", "next", claim("worker-2", 2)).serverIds()).containsExactly(1L, 2L);
    }

    @Test
    void scannerAndWorkerCannotReportAnotherWorkersLease() throws Exception {
        var first = service.work("scanner", "a", claim("worker-1", 2));
        assertThatThrownBy(() -> service.work("scanner", "b", report("worker-2", first, List.of(1L), List.of())))
                .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
        assertThatThrownBy(() -> service.heartbeat("other-scanner", "c", new LeaseRequest("worker-1", first.cycle(), first.leaseToken())))
                .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
    }

    @Test
    void failedServersWaitBeforeRetryAndAreNotCompleted() throws Exception {
        targets(1);
        var first = service.work("scanner", "claim", claim("worker", 1));
        var waiting = service.work("scanner", "failed", report("worker", first, List.of(), List.of(1L)));
        assertThat(waiting.status()).isEqualTo("WAITING");
        assertThat(service.status().retryPendingServers()).isEqualTo(1);
        clock.advance(6);
        assertThat(service.work("scanner", "retry", claim("worker", 1)).serverIds()).containsExactly(1L);
        assertThat(service.status().cycle()).isEqualTo(1);
    }

    @Test
    void missingServerListWaitsWithoutCreatingAnEmptyRound() throws Exception {
        targets();
        var waiting = service.work("scanner", "wait", claim("worker", 1));
        assertThat(waiting.status()).isEqualTo("WAITING_FOR_SERVER_LIST");
        assertThat(waiting.cycle()).isZero();
        targets(9);
        assertThat(service.work("scanner", "ready", claim("worker", 1)).serverIds()).containsExactly(9L);
    }

    @Test
    void invalidBatchAndUnassignedOrOverlappingReportsLeaveQueueUnchanged() throws Exception {
        assertThatThrownBy(() -> service.work("scanner", "invalid", claim("worker", 51))).isInstanceOf(IllegalArgumentException.class);
        var lease = service.work("scanner", "claim", claim("worker", 2));
        assertThatThrownBy(() -> service.work("scanner", "outside", report("worker", lease, List.of(99L), List.of())))
                .isInstanceOf(QuickRewardDispatchService.LeaseConflictException.class);
        assertThatThrownBy(() -> service.work("scanner", "overlap", report("worker", lease, List.of(1L), List.of(1L))))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(service.status().completedServers()).isZero();
    }

    @Test
    void failedFileWriteDoesNotCommitReservationInMemory() throws Exception {
        var layout = new StorageLayout(properties);
        storage = new AtomicJsonStorage(mapper, layout) {
            boolean fail = true;
            @Override public void writeRuntime(String path, JsonNode value) throws IOException {
                if (fail) { fail = false; throw new IOException("simulated disk failure"); }
                super.writeRuntime(path, value);
            }
        };
        service = createService();
        assertThatThrownBy(() -> service.work("scanner", "claim", claim("worker", 2))).isInstanceOf(IOException.class);
        assertThat(service.status().cycle()).isZero();
        assertThat(service.work("scanner", "claim", claim("worker", 2)).serverIds()).containsExactly(1L, 2L);
    }

    static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-11-29T00:00:00Z");
        void advance(long seconds) { now = now.plusSeconds(seconds); }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }
}
