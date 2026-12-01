package com.hacademy.datahub.web;

import java.io.IOException;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.hacademy.datahub.security.ScannerAuthenticationFilter;
import com.hacademy.datahub.service.FullScanDispatchService;
import com.hacademy.datahub.service.FullScanDispatchService.LeaseRequest;
import com.hacademy.datahub.service.FullScanDispatchService.LeaseResponse;
import com.hacademy.datahub.service.FullScanDispatchService.Status;
import com.hacademy.datahub.service.FullScanDispatchService.WorkRequest;
import com.hacademy.datahub.service.FullScanDispatchService.WorkResponse;

import jakarta.servlet.http.HttpServletRequest;

@RestController
@RequestMapping("/api/v1/full-scan")
public class FullScanDispatchController {
    private final FullScanDispatchService dispatch;
    public FullScanDispatchController(FullScanDispatchService dispatch) { this.dispatch = dispatch; }

    @PostMapping("/work")
    public ResponseEntity<WorkResponse> work(@RequestBody WorkRequest body,
            @RequestHeader("X-Request-Id") String requestId, HttpServletRequest request) throws IOException {
        return fresh(dispatch.work(scannerId(request), requestId, body));
    }
    @PostMapping("/heartbeat")
    public ResponseEntity<LeaseResponse> heartbeat(@RequestBody LeaseRequest body,
            @RequestHeader("X-Request-Id") String requestId, HttpServletRequest request) throws IOException {
        return fresh(dispatch.heartbeat(scannerId(request), requestId, body));
    }
    @PostMapping("/release")
    public ResponseEntity<LeaseResponse> release(@RequestBody LeaseRequest body,
            @RequestHeader("X-Request-Id") String requestId, HttpServletRequest request) throws IOException {
        return fresh(dispatch.release(scannerId(request), requestId, body));
    }
    @GetMapping("/status")
    public ResponseEntity<Status> status() throws IOException { return fresh(dispatch.status()); }

    @GetMapping("/servers")
    public ResponseEntity<java.util.Map<String, Object>> servers() throws IOException {
        var ids = dispatch.targetServerIds();
        return fresh(java.util.Map.of("serverIds", ids, "count", ids.size()));
    }

    private <T> ResponseEntity<T> fresh(T value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }
    private String scannerId(HttpServletRequest request) {
        Object id = request.getAttribute(ScannerAuthenticationFilter.SCANNER_ID_ATTRIBUTE);
        if (id == null) throw new IllegalArgumentException("Authenticated scanner is required");
        return String.valueOf(id);
    }
}
