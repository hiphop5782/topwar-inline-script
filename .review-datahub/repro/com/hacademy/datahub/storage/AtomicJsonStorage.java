package com.hacademy.datahub.storage;
import java.util.Optional;
import tools.jackson.databind.JsonNode;
public class AtomicJsonStorage {
    public JsonNode data;
    public Optional<JsonNode> readData(String path) { return Optional.ofNullable(data); }
    public void writeData(String path, JsonNode value) { data = value.deepCopy(); }
}
