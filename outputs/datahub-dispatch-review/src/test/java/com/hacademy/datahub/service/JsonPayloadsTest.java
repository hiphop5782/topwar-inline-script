package com.hacademy.datahub.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

class JsonPayloadsTest {
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void thiefKeyUsesObjectIdRegardlessOfLocation() {
        ObjectNode first = objectMapper.createObjectNode()
                .put("serverId", 3223)
                .put("id", "thief-1")
                .put("x", 10)
                .put("y", 20);
        ObjectNode moved = first.deepCopy()
                .put("x", 99)
                .put("y", 88)
                .put("detectedAt", "2026-09-18T03:00:00Z");

        assertThat(JsonPayloads.thiefKey(first, 3223))
                .isEqualTo(JsonPayloads.thiefKey(moved, 3223));
    }

    @Test
    void thiefKeyAcceptsPointIdAlias() {
        ObjectNode first = objectMapper.createObjectNode()
                .put("serverId", 3223)
                .put("pointId", 777)
                .put("x", 10)
                .put("y", 20);
        ObjectNode moved = first.deepCopy()
                .put("x", 120)
                .put("y", 220);

        assertThat(JsonPayloads.thiefKey(first, 3223))
                .isEqualTo(JsonPayloads.thiefKey(moved, 3223));
    }

    @Test
    void thiefKeyWithoutIdFallsBackToCoordinate() {
        ObjectNode first = objectMapper.createObjectNode()
                .put("serverId", 3223)
                .put("x", 10)
                .put("y", 20)
                .put("pointType", 133);
        ObjectNode moved = first.deepCopy()
                .put("x", 99)
                .put("y", 88);

        assertThat(JsonPayloads.thiefKey(first, 3223))
                .isNotEqualTo(JsonPayloads.thiefKey(moved, 3223));
    }

    @Test
    void thiefKeyKeepsServersSeparated() {
        ObjectNode thief = objectMapper.createObjectNode()
                .put("id", "thief-1")
                .put("x", 10)
                .put("y", 20);

        assertThat(JsonPayloads.thiefKey(thief, 3223))
                .isNotEqualTo(JsonPayloads.thiefKey(thief, 4369));
    }
}
