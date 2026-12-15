# Spring Boot 백엔드 (빌드 단계 → 실행 단계)
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
# 의존성 먼저 받아 두면 소스만 바뀔 때 다시 받지 않는다
COPY gradlew settings.gradle build.gradle ./
COPY gradle ./gradle
RUN chmod +x gradlew && ./gradlew dependencies --no-daemon -q > /dev/null
COPY src ./src
RUN ./gradlew bootJar --no-daemon -x test -q && cp build/libs/*-SNAPSHOT.jar /src/app.jar

FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --create-home --uid 10001 app
COPY --from=build /src/app.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
