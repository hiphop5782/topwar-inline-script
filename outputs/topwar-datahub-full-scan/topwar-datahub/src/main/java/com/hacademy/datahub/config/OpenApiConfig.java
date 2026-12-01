package com.hacademy.datahub.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI topwarDataHubOpenAPI() {
        return new OpenAPI()
                .info(new Info()
                        .title("TopWar DataHub API")
                        .description("TopWar 조사 데이터 통합 API")
                        .version("v1"))
                .components(new Components()
                        .addSecuritySchemes("scannerBearer",
                                new SecurityScheme()
                                        .type(SecurityScheme.Type.HTTP)
                                        .scheme("bearer"))
                        .addSecuritySchemes("scannerId",
                                new SecurityScheme()
                                        .type(SecurityScheme.Type.APIKEY)
                                        .in(SecurityScheme.In.HEADER)
                                        .name("X-Scanner-Id")));
    }
}