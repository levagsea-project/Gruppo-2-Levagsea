# Build context: repo root (needs the parent pom and game-engine, a test dependency of the backend)
FROM maven:3.9-eclipse-temurin-25 AS builder
WORKDIR /build
COPY pom.xml .
COPY game-engine/pom.xml game-engine/pom.xml
COPY engine-service/pom.xml engine-service/pom.xml
COPY backend/pom.xml backend/pom.xml
COPY game-engine/src game-engine/src
COPY backend/src backend/src
COPY data/labels data/labels
# The avatar codes, shared with the frontend
COPY data/profile/avatars.json data/profile/
# The rulebook and its English translation are bundled into the jar (GET /ruleset)
COPY docs/rules/regolamento-v*.md docs/rules/rulebook-v*.md docs/rules/
# The game text reads the public balance numbers and the params of each ability
COPY data/balance.json data/keyword.json data/evolutions.json data/synergies.json data/
# -am: the backend has game-engine as a test dependency (tests run the real card check), so the module is built too
RUN mvn -q -B -pl backend -am package -DskipTests
# The jar is named after the project version: copied under a fixed name so a version bump never breaks the image
RUN cp backend/target/backend-*.jar /build/app.jar

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=builder /build/app.jar app.jar
EXPOSE 8080
ENV SERVER_PORT=8080
ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar app.jar"]
