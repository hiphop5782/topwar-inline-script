package com.hacademy.datahub.service;

import java.io.IOException;
import java.time.Clock;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.service.QuickRewardDispatchService.LeaseRequest;
import com.hacademy.datahub.service.QuickRewardDispatchService.LeaseResponse;
import com.hacademy.datahub.service.QuickRewardDispatchService.Status;
import com.hacademy.datahub.service.QuickRewardDispatchService.WorkRequest;
import com.hacademy.datahub.service.QuickRewardDispatchService.WorkResponse;

import jakarta.annotation.PostConstruct;
import tools.jackson.databind.ObjectMapper;

/** 빠른보상과 별도의 상태 파일/설정/회차를 갖는 풀스캔 전용 큐. */
@Service
public class FullScanDispatchService {
    private final QuickRewardDispatchService queue;

    @Autowired
    public FullScanDispatchService(DataHubProperties properties, AtomicJsonStorage storage,
            SeasonalServerListService lists, ObjectMapper mapper) {
        this(properties, storage, lists, mapper, Clock.systemUTC());
    }

    FullScanDispatchService(DataHubProperties properties, AtomicJsonStorage storage,
            SeasonalServerListService lists, ObjectMapper mapper, Clock clock) {
        queue = new QuickRewardDispatchService(properties, storage, lists, mapper, clock,
                "full-scan-dispatch.json", properties.getFullScanDispatch());
    }

    @PostConstruct
    public void load() throws IOException { queue.load(); }
    public WorkResponse work(String scannerId, String requestId, WorkRequest request) throws IOException {
        return queue.work(scannerId, requestId, request);
    }
    public LeaseResponse heartbeat(String scannerId, String requestId, LeaseRequest request) throws IOException {
        return queue.heartbeat(scannerId, requestId, request);
    }
    public LeaseResponse release(String scannerId, String requestId, LeaseRequest request) throws IOException {
        return queue.release(scannerId, requestId, request);
    }
    public Status status() throws IOException { return queue.status(); }
}
