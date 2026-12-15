package com.example.coordi.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    public static final String BEARER = "bearerAuth";

    @Bean
    public OpenAPI coordiOpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("Coordi API")
                        .description("전신·얼굴 사진 분석 기반 코디 추천 API. "
                                + "POST /api/users로 받은 token을 우측 상단 Authorize에 넣고 /api/analyses를 호출한다.")
                        .version("v1"))
                .components(new Components().addSecuritySchemes(BEARER,
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer")));
    }
}
