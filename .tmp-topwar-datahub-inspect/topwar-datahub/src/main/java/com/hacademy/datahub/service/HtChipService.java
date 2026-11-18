package com.hacademy.datahub.service;

import com.hacademy.datahub.storage.AtomicJsonStorage;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class HtChipService {
    public static final String DATASET = "ht-chips";
    private static final String PATH = "chips/ht-chips.json";
    private static final int MAX_BATCH = 1_000;
    private static final int MAX_ATTRIBUTES = 30;

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;

    public HtChipService(AtomicJsonStorage storage, ObjectMapper objectMapper) {
        this.storage = storage;
        this.objectMapper = objectMapper;
    }

    public synchronized MergeResult merge(JsonNode payload) throws IOException {
        JsonNode incoming = payload.path("d");
        if (!incoming.isArray()) {
            throw new IllegalArgumentException("d must be an array");
        }
        if (incoming.size() > MAX_BATCH) {
            throw new IllegalArgumentException("batch is too large");
        }

        Map<String, ObjectNode> items = loadItems();
        int accepted = 0;

        for (JsonNode row : incoming) {
            NormalizedItem normalized = normalizeItem(row);
            if (items.putIfAbsent(normalized.key(), normalized.stored()) == null) {
                accepted++;
            }
        }

        if (accepted > 0) {
            write(items, Instant.now());
        }

        return new MergeResult(accepted, items.size());
    }

    private Map<String, ObjectNode> loadItems() throws IOException {
        Map<String, ObjectNode> result = new LinkedHashMap<>();
        JsonNode current = storage.readData(PATH).orElse(null);
        if (current == null || !current.path("items").isArray()) {
            return result;
        }

        for (JsonNode row : current.path("items")) {
            NormalizedItem normalized = normalizeStoredItem(row);
            result.putIfAbsent(normalized.key(), normalized.stored());
        }
        return result;
    }

    private NormalizedItem normalizeItem(JsonNode row) {
        if (!row.isArray() || row.size() != 4) {
            throw new IllegalArgumentException(
                    "each item must be [name, grade, baseAttributes, randomAttributes]"
            );
        }

        String name = requiredText(row.get(0), "item name", 100);
        String grade = requiredText(row.get(1), "grade", 30);
        ArrayNode base = normalizeAttributes(row.get(2));
        ArrayNode random = normalizeAttributes(row.get(3));

        return createNormalized(name, grade, base, random);
    }

    private NormalizedItem normalizeStoredItem(JsonNode row) {
        // 초기 배열 저장 버전이 존재하는 경우에도 자동으로 객체 구조로 변환한다.
        if (row.isArray()) {
            return normalizeItem(row);
        }
        if (!row.isObject()) {
            throw new IllegalArgumentException("invalid stored chip item");
        }

        String name = requiredText(row.get("name"), "item name", 100);
        String grade = requiredText(row.get("grade"), "grade", 30);
        ArrayNode base = normalizeStoredAttributes(row.get("baseAttributes"));
        ArrayNode random = normalizeStoredAttributes(row.get("randomAttributes"));
        return createNormalized(name, grade, base, random);
    }

    private NormalizedItem createNormalized(String name,
                                            String grade,
                                            ArrayNode base,
                                            ArrayNode random) {
        ArrayNode key = objectMapper.createArrayNode();
        key.add(name);
        key.add(grade);
        key.add(base);
        key.add(random);

        ObjectNode stored = objectMapper.createObjectNode();
        stored.put("name", name);
        stored.put("grade", grade);
        stored.set("baseAttributes", toStoredAttributes(base));
        stored.set("randomAttributes", toStoredAttributes(random));

        return new NormalizedItem(key.toString(), stored);
    }

    private ArrayNode normalizeStoredAttributes(JsonNode attributes) {
        if (!attributes.isArray() || attributes.size() > MAX_ATTRIBUTES) {
            throw new IllegalArgumentException("invalid stored attributes");
        }

        ArrayNode compact = objectMapper.createArrayNode();
        for (JsonNode attribute : attributes) {
            if (!attribute.isObject()) {
                throw new IllegalArgumentException("invalid stored attribute");
            }
            ArrayNode row = objectMapper.createArrayNode();
            row.add(requiredText(attribute.get("name"), "attribute name", 100));
            JsonNode value = attribute.get("value");
            if (value == null || !value.isNumber()) {
                throw new IllegalArgumentException("invalid stored attribute value");
            }
            row.add(value.decimalValue());
            compact.add(row);
        }
        return normalizeAttributes(compact);
    }

    private ArrayNode toStoredAttributes(ArrayNode compact) {
        ArrayNode stored = objectMapper.createArrayNode();
        for (JsonNode row : compact) {
            ObjectNode attribute = objectMapper.createObjectNode();
            attribute.put("name", row.get(0).asText());
            attribute.set("value", row.get(1));
            stored.add(attribute);
        }
        return stored;
    }

    private ArrayNode normalizeAttributes(JsonNode attributes) {
        if (!attributes.isArray() || attributes.size() > MAX_ATTRIBUTES) {
            throw new IllegalArgumentException("invalid attributes");
        }

        List<ArrayNode> rows = new ArrayList<>();
        for (JsonNode row : attributes) {
            if (!row.isArray() || row.size() != 2 || !row.get(1).isNumber()) {
                throw new IllegalArgumentException("each attribute must be [name, numericValue]");
            }

            String name = requiredText(row.get(0), "attribute name", 100);
            if (row.get(1).decimalValue().abs().compareTo(new java.math.BigDecimal("1000000")) > 0) {
                throw new IllegalArgumentException("attribute value is too large");
            }

            ArrayNode normalized = objectMapper.createArrayNode();
            normalized.add(name);
            normalized.add(row.get(1).decimalValue().stripTrailingZeros());
            rows.add(normalized);
        }

        rows.sort(Comparator
                .comparing((ArrayNode row) -> row.get(0).asText())
                .thenComparing(row -> row.get(1).decimalValue()));

        ArrayNode normalized = objectMapper.createArrayNode();
        rows.forEach(normalized::add);
        return normalized;
    }

    private String requiredText(JsonNode value, String field, int maxLength) {
        String text = value == null ? "" : value.asText("").trim();
        if (text.isEmpty() || text.length() > maxLength) {
            throw new IllegalArgumentException("invalid " + field);
        }
        return text;
    }

    private void write(Map<String, ObjectNode> items, Instant now) throws IOException {
        ObjectNode root = objectMapper.createObjectNode();
        ArrayNode output = root.put("version", 1)
                .put("updatedAt", now.toString())
                .put("count", items.size())
                .putArray("items");
        items.values().forEach(output::add);
        storage.writeData(PATH, root);
    }

    public record MergeResult(int accepted, int total) {}
    private record NormalizedItem(String key, ObjectNode stored) {}
}
