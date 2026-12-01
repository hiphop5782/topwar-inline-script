package com.hacademy.datahub;

import com.hacademy.datahub.config.DataHubProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.scheduling.annotation.EnableScheduling;

@EnableScheduling
@EnableConfigurationProperties(DataHubProperties.class)
@SpringBootApplication
public class DataHubApplication {
    public static void main(String[] args) {
        SpringApplication.run(DataHubApplication.class, args);
    }
}
