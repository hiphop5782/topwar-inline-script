package com.hacademy.datahub.config;

import java.util.ArrayList;
import java.util.List;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

@Configuration
public class CorsFilterConfig {

    @Bean
    FilterRegistrationBean<CorsFilter> corsFilter(
            DataHubProperties properties
    ) {
        CorsConfiguration config =
                new CorsConfiguration();

        List<String> allowedOrigins =
                new ArrayList<>(
                        properties
                                .getSecurity()
                                .getAllowedOrigins()
                );

        // 운영 프론트
        addIfAbsent(
                allowedOrigins,
                "https://www.progamer.info"
        );

        addIfAbsent(
                allowedOrigins,
                "https://progamer.info"
        );

        // GitHub Pages 원본 주소로 접속하는 경우
        addIfAbsent(
                allowedOrigins,
                "https://hiphop5782.github.io"
        );

        // Vite 개발 서버
        addIfAbsent(
                allowedOrigins,
                "http://localhost:5656"
        );

        addIfAbsent(
                allowedOrigins,
                "http://127.0.0.1:5656"
        );

        config.setAllowedOrigins(
                allowedOrigins
        );

        config.setAllowedMethods(
                List.of(
                        "GET",
                        "POST",
                        "OPTIONS"
                )
        );

        config.setAllowedHeaders(
                List.of(
                        "Accept",
                        "Authorization",
                        "Cache-Control",
                        "Content-Type",
                        "Origin",
                        "Pragma",
                        "X-Scanner-Id",
                        "X-Request-Id"
                )
        );

        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source =
                new UrlBasedCorsConfigurationSource();

        source.registerCorsConfiguration(
                "/api/**",
                config
        );

        source.registerCorsConfiguration(
                "/status",
                config
        );

        source.registerCorsConfiguration(
                "/ht-chip-collect",
                config
        );

        FilterRegistrationBean<CorsFilter> bean =
                new FilterRegistrationBean<>(
                        new CorsFilter(source)
                );

        bean.setOrder(
                Ordered.HIGHEST_PRECEDENCE
        );

        return bean;
    }

    private static void addIfAbsent(
            List<String> origins,
            String origin
    ) {
        if (!origins.contains(origin)) {
            origins.add(origin);
        }
    }
}