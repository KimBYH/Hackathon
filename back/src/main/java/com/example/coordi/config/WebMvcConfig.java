package com.example.coordi.config;

import com.example.coordi.user.AuthUserArgumentResolver;
import com.example.coordi.user.UserService;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;

@Configuration
public class WebMvcConfig implements WebMvcConfigurer {

    private final UserService userService;

    public WebMvcConfig(UserService userService) {
        this.userService = userService;
    }

    @Override
    public void addArgumentResolvers(List<HandlerMethodArgumentResolver> resolvers) {
        resolvers.add(new AuthUserArgumentResolver(userService));
    }

    /**
     * 웹 버전(브라우저)만 필요하다. 휴대폰 앱(Expo Go)은 CORS를 쓰지 않는다.
     * 내 PC(localhost)와 같은 와이파이의 내부 IP(192.168.x.x, 10.x.x.x, 172.x.x.x)에서 연 웹을 허용한다.
     * docker compose의 web 컨테이너를 휴대폰 브라우저로 http://PC IP:8081 에서 열 때 필요하다.
     * 쿠키를 쓰지 않고 토큰은 각 웹 주소의 저장소에만 있어서, 다른 사이트가 이 허용을 이용해 로그인된 요청을 보낼 수는 없다.
     * 공개 도메인으로 배포할 때는 실제 웹 주소로 바꾼다.
     */
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**")
                .allowedOriginPatterns(
                        "http://localhost:[*]", "http://127.0.0.1:[*]",
                        "http://192.168.*.*:[*]", "http://10.*.*.*:[*]", "http://172.*.*.*:[*]")
                .allowedMethods("GET", "POST", "DELETE", "OPTIONS")
                .allowedHeaders("Authorization", "Content-Type")
                .maxAge(3600);
    }
}
