package com.hacademy.datahub.config;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

@Component
public class ScannerKeyStartupLogger {

    private static final Logger log =
            LoggerFactory.getLogger(ScannerKeyStartupLogger.class);

    private final DataHubProperties properties;

    public ScannerKeyStartupLogger(DataHubProperties properties) {
        this.properties = properties;
    }

    @PostConstruct
    public void logRegisteredScannerIds() {
        log.info(
                "Registered scanner IDs: {}",
                properties.getSecurity()
                        .getScannerKeys()
                        .keySet()
        );
    }
}