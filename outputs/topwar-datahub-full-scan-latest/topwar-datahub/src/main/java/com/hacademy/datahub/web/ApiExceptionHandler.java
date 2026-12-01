package com.hacademy.datahub.web;

import com.hacademy.datahub.error.InvalidServerListException;
import com.hacademy.datahub.service.QuickRewardDispatchService.LeaseConflictException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.io.IOException;
import java.util.Map;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(LeaseConflictException.class)
    ResponseEntity<Map<String, Object>> leaseConflict(LeaseConflictException error) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("ok", false, "error", "lease_conflict", "message", error.getMessage()));
    }

    @ExceptionHandler(InvalidServerListException.class)
    ResponseEntity<Map<String, Object>> invalidServerList(InvalidServerListException error) {
        return ResponseEntity.badRequest().body(Map.of("ok", false, "error", error.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<Map<String, Object>> badRequest(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(Map.of("ok", false, "error", error.getMessage()));
    }

    @ExceptionHandler(IOException.class)
    ResponseEntity<Map<String, Object>> storageFailure(IOException error) {
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("ok", false, "error", "storage failure"));
    }
}
