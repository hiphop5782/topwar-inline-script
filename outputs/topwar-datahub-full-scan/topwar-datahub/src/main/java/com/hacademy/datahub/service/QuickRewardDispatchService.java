package com.hacademy.datahub.service;

import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.ResponseStatus;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.storage.AtomicJsonStorage;

import jakarta.annotation.PostConstruct;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 한 BE 프로세스에서 사용하는 빠른보상 공동 작업 큐.
 * 모든 상태 변경은 같은 모니터에서 처리하며, 파일 저장 성공 후 메모리에 반영한다.
 * 예약 시간은 BE 시계로 판정하고, 조사기 인증과 실행별 workerId를 함께 검증한다.
 */
@Service
public class QuickRewardDispatchService {
    private static final String STATE_PATH = "quick-reward-dispatch.json";
    private static final int RECEIPT_LIMIT = 2048;
    private static final long RECEIPT_TTL_MS = Duration.ofHours(24).toMillis();
    private final DataHubProperties properties;
    private final AtomicJsonStorage storage;
    private final SeasonalServerListService serverLists;
    private final ObjectMapper mapper;
    private final Clock clock;
    private final String statePath;
    private final DataHubProperties.QuickRewardDispatch dispatchSettings;
    private State state = new State();

    @Autowired
    public QuickRewardDispatchService(DataHubProperties properties, AtomicJsonStorage storage,
            SeasonalServerListService serverLists, ObjectMapper mapper) {
        this(properties, storage, serverLists, mapper, Clock.systemUTC());
    }

    QuickRewardDispatchService(DataHubProperties properties, AtomicJsonStorage storage,
            SeasonalServerListService serverLists, ObjectMapper mapper, Clock clock) {
        this(properties, storage, serverLists, mapper, clock, STATE_PATH, properties.getQuickRewardDispatch());
    }

    QuickRewardDispatchService(DataHubProperties properties, AtomicJsonStorage storage,
            SeasonalServerListService serverLists, ObjectMapper mapper, Clock clock,
            String statePath, DataHubProperties.QuickRewardDispatch dispatchSettings) {
        this.properties = properties;
        this.storage = storage;
        this.serverLists = serverLists;
        this.mapper = mapper;
        this.clock = clock;
        this.statePath = statePath;
        this.dispatchSettings = dispatchSettings;
    }

    @PostConstruct
    public synchronized void load() throws IOException {
        validateSettings();
        JsonNode saved = storage.readRuntime(statePath).orElse(null);
        if (saved != null) {
            State loaded = mapper.treeToValue(saved, State.class);
            if (loaded.schemaVersion != 1 || loaded.jobs == null || loaded.leases == null || loaded.receipts == null)
                throw new IOException("Unsupported or corrupt quick reward dispatch state");
            state = loaded;
        }
    }

    public synchronized WorkResponse work(String scannerId, String requestId, WorkRequest request) throws IOException {
        requireIdentity(scannerId, requestId, request == null ? null : request.workerId());
        validateSettings();
        int count = request.requestedCount() == null ? settings().getBatchSize() : request.requestedCount();
        if (count < 1 || count > settings().getMaximumBatchSize())
            throw new IllegalArgumentException("requestedCount must be between 1 and " + settings().getMaximumBatchSize());
        WorkResponse replay = replay("work", scannerId, requestId, request, WorkResponse.class);
        if (replay != null) return replay;
        long now = clock.millis();
        State next = copy();
        expire(next, now);
        List<Long> completed = ids(request.completedServerIds());
        List<Long> failed = ids(request.failedServerIds());
        Set<Long> overlap = new HashSet<>(completed);
        overlap.retainAll(failed);
        if (!overlap.isEmpty()) throw new IllegalArgumentException("completed and failed servers overlap");

        if (request.leaseToken() != null && !request.leaseToken().isBlank()) {
            Lease lease = requireLease(next, scannerId, request.workerId(), request.cycle(), request.leaseToken());
            Set<Long> reported = new HashSet<>(completed);
            reported.addAll(failed);
            if (!lease.serverIds.containsAll(reported))
                throw new LeaseConflictException("Report contains a server outside this lease");
            for (long id : completed) {
                Job job = next.jobs.get(String.valueOf(id));
                job.completed = true;
                job.leaseToken = null;
                job.notBefore = 0;
            }
            for (long id : failed) {
                Job job = next.jobs.get(String.valueOf(id));
                job.leaseToken = null;
                job.failures = Math.min(job.failures + 1, 1000);
                job.notBefore = now + Math.min(60000L,
                        settings().getRetryDelay().toMillis() * (1L << Math.min(job.failures - 1, 4)));
            }
            lease.serverIds.removeAll(reported);
            if (lease.serverIds.isEmpty()) next.leases.remove(lease.token);
        } else if (!completed.isEmpty() || !failed.isEmpty() || request.cycle() != null) {
            throw new IllegalArgumentException("Completion report requires cycle and leaseToken");
        }

        // 응답을 잃어버린 조사기가 다른 요청 ID로 다시 접속해도 기존 예약을 반환한다.
        Lease active = next.leases.values().stream()
                .filter(l -> l.scannerId.equals(scannerId) && l.workerId.equals(request.workerId()))
                .findFirst().orElse(null);
        if (active != null) {
            active.expiresAt = now + settings().getLeaseDuration().toMillis();
            return saveWork(next, scannerId, requestId, request, response("ASSIGNED", next, active), now);
        }

        boolean finished = !next.jobs.isEmpty() && next.jobs.values().stream().allMatch(job -> job.completed);
        if (finished && next.finishedAt == 0) next.finishedAt = now;
        if (next.cycle == 0 || (finished && settings().isRepeat())) {
            List<Long> targets = serverLists.readQuickRewardServerIds();
            if (targets.isEmpty())
                return saveWork(next, scannerId, requestId, request, response("WAITING_FOR_SERVER_LIST", next, null), now);
            next.cycle++;
            next.startedAt = now;
            next.finishedAt = 0;
            next.jobs.clear();
            next.leases.clear();
            for (long id : targets) next.jobs.put(String.valueOf(id), new Job());
        } else if (finished) {
            return saveWork(next, scannerId, requestId, request, response("COMPLETE", next, null), now);
        }

        Lease lease = new Lease();
        lease.scannerId = scannerId;
        lease.workerId = request.workerId();
        lease.cycle = next.cycle;
        lease.token = UUID.randomUUID().toString();
        lease.expiresAt = now + settings().getLeaseDuration().toMillis();
        for (Map.Entry<String, Job> entry : next.jobs.entrySet()) {
            Job job = entry.getValue();
            if (job.completed || job.leaseToken != null || job.notBefore > now) continue;
            job.leaseToken = lease.token;
            lease.serverIds.add(Long.parseLong(entry.getKey()));
            if (lease.serverIds.size() >= count) break;
        }
        if (lease.serverIds.isEmpty())
            return saveWork(next, scannerId, requestId, request, response("WAITING", next, null), now);
        next.leases.put(lease.token, lease);
        return saveWork(next, scannerId, requestId, request, response("ASSIGNED", next, lease), now);
    }

    public synchronized LeaseResponse heartbeat(String scannerId, String requestId, LeaseRequest request) throws IOException {
        return changeLease(scannerId, requestId, request, false);
    }

    public synchronized LeaseResponse release(String scannerId, String requestId, LeaseRequest request) throws IOException {
        return changeLease(scannerId, requestId, request, true);
    }

    private LeaseResponse changeLease(String scannerId, String requestId, LeaseRequest request, boolean release) throws IOException {
        requireIdentity(scannerId, requestId, request == null ? null : request.workerId());
        validateSettings();
        String operation = release ? "release" : "heartbeat";
        LeaseResponse replay = replay(operation, scannerId, requestId, request, LeaseResponse.class);
        if (replay != null) return replay;
        State next = copy();
        long now = clock.millis();
        expire(next, now);
        Lease lease = requireLease(next, scannerId, request.workerId(), request.cycle(), request.leaseToken());
        int count = lease.serverIds.size();
        if (release) {
            for (long id : lease.serverIds) next.jobs.get(String.valueOf(id)).leaseToken = null;
            next.leases.remove(lease.token);
        } else lease.expiresAt = now + settings().getLeaseDuration().toMillis();
        LeaseResponse response = new LeaseResponse(release ? "RELEASED" : "RENEWED", next.cycle,
                lease.token, release ? null : Instant.ofEpochMilli(lease.expiresAt), count);
        remember(next, operation, scannerId, requestId, request, response, now);
        commit(next);
        return response;
    }

    public synchronized Status status() throws IOException {
        long now = clock.millis();
        State next = copy();
        if (expire(next, now)) commit(next);
        long done = next.jobs.values().stream().filter(j -> j.completed).count();
        long reserved = next.jobs.values().stream().filter(j -> j.leaseToken != null).count();
        long delayed = next.jobs.values().stream().filter(j -> !j.completed && j.leaseToken == null && j.notBefore > now).count();
        long pending = next.jobs.size() - done - reserved - delayed;
        return new Status(next.cycle, next.jobs.size(), done, reserved, pending, delayed,
                next.leases.size(), settings().isRepeat(), instant(next.startedAt), instant(next.finishedAt));
    }

    private WorkResponse response(String status, State next, Lease lease) {
        return new WorkResponse(status, next.cycle, lease == null ? null : lease.token,
                lease == null ? List.of() : List.copyOf(lease.serverIds),
                lease == null ? null : Instant.ofEpochMilli(lease.expiresAt),
                settings().getRetryDelay().toMillis(), settings().getHeartbeatInterval().toMillis());
    }

    private WorkResponse saveWork(State next, String scannerId, String requestId, WorkRequest request,
            WorkResponse response, long now) throws IOException {
        remember(next, "work", scannerId, requestId, request, response, now);
        commit(next);
        return response;
    }

    private void commit(State next) throws IOException {
        storage.writeRuntime(statePath, mapper.valueToTree(next));
        state = next;
    }

    private State copy() { return mapper.treeToValue(mapper.valueToTree(state), State.class); }
    private DataHubProperties.QuickRewardDispatch settings() { return dispatchSettings; }
    private Instant instant(long epoch) { return epoch == 0 ? null : Instant.ofEpochMilli(epoch); }

    private boolean expire(State next, long now) {
        List<Lease> expired = next.leases.values().stream().filter(l -> l.expiresAt <= now).toList();
        for (Lease lease : expired) {
            for (long id : lease.serverIds) {
                Job job = next.jobs.get(String.valueOf(id));
                if (job != null && Objects.equals(job.leaseToken, lease.token)) job.leaseToken = null;
            }
            next.leases.remove(lease.token);
        }
        return !expired.isEmpty();
    }

    private Lease requireLease(State next, String scannerId, String workerId, Long cycle, String token) {
        Lease lease = token == null ? null : next.leases.get(token);
        if (lease == null || cycle == null || cycle != next.cycle || lease.cycle != cycle
                || !scannerId.equals(lease.scannerId) || !workerId.equals(lease.workerId))
            throw new LeaseConflictException("Lease expired, belongs to another worker, or cycle has changed");
        return lease;
    }

    private List<Long> ids(List<Long> source) {
        if (source == null) return List.of();
        // 설정을 낮추기 전에 배정한 큰 묶음도 정상 완료 보고를 받을 수 있다.
        if (source.size() > 500) throw new IllegalArgumentException("Too many reported server IDs");
        LinkedHashSet<Long> result = new LinkedHashSet<>();
        for (Long id : source) {
            if (id == null || id <= 0) throw new IllegalArgumentException("Invalid server ID");
            result.add(id);
        }
        return List.copyOf(result);
    }

    private void requireIdentity(String scannerId, String requestId, String workerId) {
        if (scannerId == null || scannerId.isBlank()) throw new IllegalArgumentException("Authenticated scanner is required");
        if (workerId == null || !workerId.matches("[A-Za-z0-9._:-]{1,128}"))
            throw new IllegalArgumentException("workerId must be 1-128 letters, digits, dots, underscores, colons or hyphens");
        if (requestId == null || !requestId.matches("[A-Za-z0-9._:-]{1,128}"))
            throw new IllegalArgumentException("X-Request-Id is required (1-128 identifier characters)");
    }

    private void validateSettings() {
        var s = settings();
        if (s.getBatchSize() < 1 || s.getMaximumBatchSize() < s.getBatchSize() || s.getMaximumBatchSize() > 500)
            throw new IllegalArgumentException("Invalid quick reward batch size settings");
        if (s.getLeaseDuration() == null || s.getHeartbeatInterval() == null || s.getRetryDelay() == null
                || s.getLeaseDuration().toMillis() < 1000 || s.getHeartbeatInterval().toMillis() < 100
                || s.getHeartbeatInterval().toMillis() * 2 >= s.getLeaseDuration().toMillis()
                || s.getRetryDelay().toMillis() < 100 || s.getRetryDelay().toMillis() > 60000)
            throw new IllegalArgumentException("Invalid quick reward lease/heartbeat/retry settings");
    }

    private String receiptKey(String scannerId, String requestId) {
        return scannerId.length() + ":" + scannerId + ":" + requestId;
    }

    private <T> T replay(String operation, String scannerId, String requestId, Object request, Class<T> type) {
        Receipt receipt = state.receipts.get(receiptKey(scannerId, requestId));
        if (receipt == null || receipt.recordedAt + RECEIPT_TTL_MS <= clock.millis()) return null;
        if (!operation.equals(receipt.operation) || !mapper.valueToTree(request).equals(receipt.request))
            throw new LeaseConflictException("X-Request-Id was already used for a different request");
        return mapper.treeToValue(receipt.response, type);
    }

    private void remember(State next, String operation, String scannerId, String requestId,
            Object request, Object response, long now) {
        next.receipts.entrySet().removeIf(e -> e.getValue().recordedAt + RECEIPT_TTL_MS <= now);
        while (next.receipts.size() >= RECEIPT_LIMIT) next.receipts.remove(next.receipts.keySet().iterator().next());
        Receipt receipt = new Receipt();
        receipt.operation = operation;
        receipt.request = mapper.valueToTree(request);
        receipt.response = mapper.valueToTree(response);
        receipt.recordedAt = now;
        next.receipts.put(receiptKey(scannerId, requestId), receipt);
    }

    public record WorkRequest(String workerId, Integer requestedCount, Long cycle, String leaseToken,
            List<Long> completedServerIds, List<Long> failedServerIds) {}
    public record LeaseRequest(String workerId, Long cycle, String leaseToken) {}
    public record WorkResponse(String status, long cycle, String leaseToken, List<Long> serverIds,
            Instant expiresAt, long retryAfterMillis, long heartbeatIntervalMillis) {}
    public record LeaseResponse(String status, long cycle, String leaseToken, Instant expiresAt, int serverCount) {}
    public record Status(long cycle, int totalServers, long completedServers, long reservedServers,
            long pendingServers, long retryPendingServers, int activeWorkers, boolean repeat,
            Instant startedAt, Instant finishedAt) {}

    public static class State {
        public int schemaVersion = 1;
        public long cycle;
        public long startedAt;
        public long finishedAt;
        public Map<String, Job> jobs = new LinkedHashMap<>();
        public Map<String, Lease> leases = new LinkedHashMap<>();
        public Map<String, Receipt> receipts = new LinkedHashMap<>();
    }
    public static class Job {
        public boolean completed;
        public String leaseToken;
        public int failures;
        public long notBefore;
    }
    public static class Lease {
        public String scannerId;
        public String workerId;
        public long cycle;
        public String token;
        public long expiresAt;
        public List<Long> serverIds = new ArrayList<>();
    }
    public static class Receipt {
        public String operation;
        public JsonNode request;
        public JsonNode response;
        public long recordedAt;
    }
    @ResponseStatus(HttpStatus.CONFLICT)
    public static class LeaseConflictException extends RuntimeException {
        public LeaseConflictException(String message) { super(message); }
    }
}
