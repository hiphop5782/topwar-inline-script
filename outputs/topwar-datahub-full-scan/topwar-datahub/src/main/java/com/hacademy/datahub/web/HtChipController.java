package com.hacademy.datahub.web;

import com.hacademy.datahub.service.HtChipService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.time.Instant;

@RestController
public class HtChipController {
    private final HtChipService service;

    public HtChipController(HtChipService service) {
        this.service = service;
    }

    @PostMapping(
            path = "/ht-chip-collect",
            consumes = "application/json",
            produces = "application/json"
    )
    ResponseEntity<CollectResponse> collect(@RequestBody JsonNode payload) throws IOException {
        HtChipService.MergeResult result = service.merge(payload);
        return ResponseEntity.ok(new CollectResponse(
                true,
                result.accepted(),
                result.total(),
                Instant.now()
        ));
    }

    record CollectResponse(boolean ok, int accepted, int total, Instant receivedAt) {}
}
