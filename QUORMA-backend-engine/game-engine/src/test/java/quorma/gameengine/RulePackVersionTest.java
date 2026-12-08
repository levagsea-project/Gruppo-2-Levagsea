package quorma.gameengine;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * One engine version, one rule pack (docs/rules/VERSIONING.md, section 5). The backend sends a replay to the engine image
 * of the match's engine version, so two rule packs under one version would leave the older matches with no image that
 * can replay them. This test fails when the rule pack changes and the engine version does not: bump the engine version
 * (the root pom) and add the new pair to {@code rule-packs-by-engine-version.json}.
 */
class RulePackVersionTest {

    private static final Path RECORD = Path.of("src", "test", "resources", "rule-packs-by-engine-version.json");

    @Test
    void theRulePackOfThisEngineVersionIsTheRecordedOne() throws IOException {
        JsonNode versions = JsonMapper.builder().build()
                .readTree(Files.readString(RECORD, StandardCharsets.UTF_8)).get("versions");
        String version = EngineVersion.VERSION;
        String hash = new GameEngine().rulesetHash();

        assertTrue(versions.has(version), "engine " + version + " has no recorded rule pack: add \"" + version + "\": \""
                + hash + "\" to " + RECORD.getFileName() + " (a new engine version adds its line)");
        assertEquals(versions.get(version).asString(), hash, "the rule pack changed under engine " + version
                + ": bump the engine version in the root pom and add \"<new version>\": \"" + hash + "\" to "
                + RECORD.getFileName() + "; the recorded line stays as it is");
    }

    @Test
    void everyRecordedHashIsASha256() throws IOException {
        JsonNode versions = JsonMapper.builder().build()
                .readTree(Files.readString(RECORD, StandardCharsets.UTF_8)).get("versions");
        versions.properties().forEach(e -> assertTrue(e.getValue().asString().matches("[0-9a-f]{64}"),
                e.getKey() + ": not a SHA-256"));
    }
}
