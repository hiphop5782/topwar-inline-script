package com.hacademy.datahub.security;

import com.hacademy.datahub.config.DataHubProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@Component
public class ScannerAuthenticationFilter
        extends OncePerRequestFilter {

    public static final String SCANNER_ID_ATTRIBUTE =
            ScannerAuthenticationFilter.class.getName()
                    + ".scannerId";

    private final DataHubProperties properties;
    private final ObjectMapper objectMapper;

    public ScannerAuthenticationFilter(
            DataHubProperties properties,
            ObjectMapper objectMapper) {

        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(
            HttpServletRequest request) {

        String method = request.getMethod();
        String path = request.getRequestURI();

        // API 경로가 아니면 scanner 인증을 적용하지 않는다.
        if (!path.startsWith("/api/v1/")) {
            return true;
        }

        // CORS 사전 요청에는 scanner 인증을 적용하지 않는다.
        if ("OPTIONS".equalsIgnoreCase(method)) {
            return true;
        }

        // 도시보상 및 도둑 조회 API는 GET 요청만 공개한다.
        if ("GET".equalsIgnoreCase(method)
                && path.startsWith("/api/v1/data/")) {
            return true;
        }

        // 나머지 /api/v1/** 요청에는 scanner 인증을 적용한다.
        return false;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain chain)
            throws ServletException, IOException {

        String scannerId =
                request.getHeader("X-Scanner-Id");

        String authorization =
                request.getHeader("Authorization");

        String suppliedKey =
                authorization != null
                        && authorization.startsWith("Bearer ")
                        ? authorization.substring(7).trim()
                        : "";

        String expectedKey =
                scannerId == null
                        ? null
                        : properties.getSecurity()
                                .getScannerKeys()
                                .get(scannerId);

        if (expectedKey == null
                || expectedKey.isBlank()
                || !constantTimeEquals(
                        expectedKey,
                        suppliedKey)) {

            writeUnauthorized(response);
            return;
        }

        request.setAttribute(
                SCANNER_ID_ATTRIBUTE,
                scannerId
        );

        chain.doFilter(request, response);
    }

    private void writeUnauthorized(
            HttpServletResponse response)
            throws IOException {

        ObjectNode body =
                objectMapper.createObjectNode();

        body.put("ok", false);
        body.put(
                "error",
                "unauthorized scanner"
        );

        response.setStatus(
                HttpServletResponse.SC_UNAUTHORIZED
        );

        response.setCharacterEncoding(
                StandardCharsets.UTF_8.name()
        );

        response.setContentType(
                MediaType.APPLICATION_JSON_VALUE
        );

        response.getWriter().write(
                objectMapper.writeValueAsString(body)
        );
    }

    private boolean constantTimeEquals(
            String expected,
            String actual) {

        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8)
        );
    }
}