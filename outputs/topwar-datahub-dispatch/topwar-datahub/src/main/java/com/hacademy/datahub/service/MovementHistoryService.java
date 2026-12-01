package com.hacademy.datahub.service;

import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.hacademy.datahub.storage.AtomicJsonStorage;

import jakarta.annotation.PostConstruct;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

@Service
public class MovementHistoryService {

    private static final ZoneOffset TOPWAR_TIMEZONE =
            ZoneOffset.ofHours(8);

    /*
     * Map이 Top100 이동을 며칠 뒤 확인할 수도 있으므로
     * cross-source인 경우 최근 14일 이동을 확인한다.
     */
    private static final int RECENT_DUPLICATE_DAYS =
            14;

    private static final String DIRTY_STATE_FILE =
            "movement-dirty-paths.json";

    private final AtomicJsonStorage storage;
    private final ObjectMapper objectMapper;

    private final Set<String> dirtyPaths =
            new LinkedHashSet<>();

    public MovementHistoryService(
            AtomicJsonStorage storage,
            ObjectMapper objectMapper
    ) {
        this.storage = storage;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public synchronized void restoreDirtyPaths()
            throws IOException {

        JsonNode state =
                storage.readRuntime(
                        DIRTY_STATE_FILE
                ).orElse(null);

        if (state == null
                || !state.path("paths")
                .isArray()) {
            return;
        }

        state.path("paths")
                .forEach(value -> {

                    String path =
                            value.asText("")
                                    .trim();

                    if (!path.isEmpty()) {
                        dirtyPaths.add(
                                path
                        );
                    }
                });
    }

    public synchronized MergeResult merge(
            List<ObjectNode> detectedRows
    ) throws IOException {

        if (detectedRows == null
                || detectedRows.isEmpty()) {

            return new MergeResult(
                    0,
                    0,
                    0,
                    Set.of()
            );
        }

        Map<String, HistoryDocument> documents =
                new LinkedHashMap<>();

        int added = 0;
        int updated = 0;

        for (ObjectNode incoming : detectedRows) {

            String uid =
                    text(
                            incoming,
                            "uid"
                    );

            long fromServer =
                    number(
                            incoming,
                            "fromServer",
                            0
                    );

            long toServer =
                    number(
                            incoming,
                            "toServer",
                            0
                    );

            if (
                    uid == null
                            || fromServer <= 0
                            || toServer <= 0
                            || fromServer == toServer
            ) {
                continue;
            }

            Instant detectedAt =
                    instant(
                            text(
                                    incoming,
                                    "detectedAt"
                            ),
                            Instant.now()
                    );

            LocalDate eventDate =
                    detectedAt
                            .atOffset(
                                    TOPWAR_TIMEZONE
                            )
                            .toLocalDate();

            /*
             * 기존 Top100→Top100는 같은 날짜만 중복검사한다.
             *
             * CROSS_SOURCE는 Map이 며칠 뒤 확인할 수 있기 때문에
             * 최근 14일을 확인한다.
             */
            int lookbackDays =
                    "CROSS_SOURCE".equals(
                            text(
                                    incoming,
                                    "source"
                            )
                    )
                            ? RECENT_DUPLICATE_DAYS
                            : 0;

            ExistingMovement existing =
                    findRecentMovement(
                            documents,
                            eventDate,
                            movementKey(
                                    uid,
                                    fromServer,
                                    toServer
                            ),
                            lookbackDays
                    );

            if (existing != null) {

                if (enrichExisting(
                        existing.row(),
                        incoming
                )) {

                    existing.document()
                            .changed = true;

                    updated++;
                }

                continue;
            }

            String path =
                    movementPath(
                            eventDate
                    );

            HistoryDocument document =
                    document(
                            documents,
                            path,
                            eventDate
                    );

            document.rows.add(
                    incoming.deepCopy()
            );

            document.changed = true;

            added++;
        }

        Set<String> touched =
                new LinkedHashSet<>();

        for (
                HistoryDocument document
                : documents.values()
        ) {

            if (!document.changed) {
                continue;
            }

            sortRows(
                    document.rows
            );

            document.root.put(
                    "version",
                    1
            );

            document.root.put(
                    "date",
                    document.date
                            .toString()
            );

            document.root.put(
                    "serverTimezone",
                    "UTC+8"
            );

            document.root.put(
                    "serverResetAt",
                    "00:00 UTC+8 (01:00 Asia/Seoul)"
            );

            document.root.put(
                    "updatedAt",
                    Instant.now()
                            .toString()
            );

            document.root.set(
                    "rows",
                    document.rows
            );

            storage.writeData(
                    document.path,
                    document.root
            );

            dirtyPaths.add(
                    document.path
            );

            touched.add(
                    document.path
            );
        }

        if (!touched.isEmpty()) {
            persistDirtyPaths();
        }

        return new MergeResult(
                detectedRows.size(),
                added,
                updated,
                Set.copyOf(
                        touched
                )
        );
    }

    public synchronized Set<String> dirtyPaths() {

        return Set.copyOf(
                dirtyPaths
        );
    }

    public synchronized void acknowledgePublished(
            Collection<String> paths
    ) throws IOException {

        if (paths == null
                || paths.isEmpty()) {
            return;
        }

        boolean changed =
                dirtyPaths.removeAll(
                        new HashSet<>(
                                paths
                        )
                );

        if (changed) {
            persistDirtyPaths();
        }
    }

    private ExistingMovement findRecentMovement(
            Map<String, HistoryDocument> documents,
            LocalDate eventDate,
            String key,
            int lookbackDays
    ) throws IOException {

        for (
                int i = 0;
                i <= Math.max(
                        0,
                        lookbackDays
                );
                i++
        ) {

            LocalDate date =
                    eventDate.minusDays(i);

            String path =
                    movementPath(date);

            HistoryDocument document =
                    document(
                            documents,
                            path,
                            date
                    );

            for (
                    JsonNode row
                    : document.rows
            ) {

                if (!row.isObject()) {
                    continue;
                }

                if (
                        key.equals(
                                movementKey(
                                        row
                                )
                        )
                ) {

                    return new ExistingMovement(
                            document,
                            (ObjectNode) row
                    );
                }
            }
        }

        return null;
    }

    private HistoryDocument document(
            Map<String, HistoryDocument> documents,
            String path,
            LocalDate date
    ) throws IOException {

        HistoryDocument cached =
                documents.get(path);

        if (cached != null) {
            return cached;
        }

        JsonNode existing =
                storage.readData(
                        path
                ).orElse(null);

        ObjectNode root =
                objectMapper
                        .createObjectNode();

        ArrayNode rows = objectMapper.createArrayNode();

        if (existing != null && existing.isArray()) {

            for (JsonNode value : existing) {
                rows.add(value.deepCopy());
            }

        }
        else if (existing != null && existing.isObject()) {

            root = (ObjectNode) existing.deepCopy();

            JsonNode existingRows =
                    root.path("rows");

            if (existingRows.isArray()) {

                for (JsonNode value : existingRows) {
                    rows.add(value.deepCopy());
                }
            }
        }

        HistoryDocument result =
                new HistoryDocument(
                        path,
                        date,
                        root,
                        rows
                );

        documents.put(
                path,
                result
        );

        return result;
    }

    private boolean enrichExisting(
            ObjectNode existing,
            ObjectNode incoming
    ) {

        boolean changed =
                false;

        String incomingDetectedAt =
                text(
                        incoming,
                        "detectedAt"
                );

        if (
                incomingDetectedAt != null
                        && !incomingDetectedAt.equals(
                                text(
                                        existing,
                                        "lastConfirmedAt"
                                )
                        )
        ) {

            existing.put(
                    "lastConfirmedAt",
                    incomingDetectedAt
            );

            changed = true;
        }

        boolean top100 =
                sourcePresent(
                        existing,
                        "TOP100"
                )
                        || sourcePresent(
                        incoming,
                        "TOP100"
                );

        boolean map =
                sourcePresent(
                        existing,
                        "MAP"
                )
                        || sourcePresent(
                        incoming,
                        "MAP"
                );

        if (
                top100
                        && !existing
                        .path(
                                "detectedByTop100"
                        )
                        .booleanValue(false)
        ) {

            existing.put(
                    "detectedByTop100",
                    true
            );

            changed = true;
        }

        if (
                map
                        && !existing
                        .path(
                                "detectedByMap"
                        )
                        .booleanValue(false)
        ) {

            existing.put(
                    "detectedByMap",
                    true
            );

            changed = true;
        }

        /*
         * Top100 + Map 양쪽에서 확인되면 확정
         */
        if (
                map
                        && top100
                        && !"CONFIRMED".equals(
                        text(
                                existing,
                                "status"
                        )
                )
        ) {

            existing.put(
                    "status",
                    "CONFIRMED"
            );

            changed = true;
        }

        Set<String> sources =
                new LinkedHashSet<>();

        JsonNode existingSources =
                existing.path(
                        "sources"
                );

        if (existingSources.isArray()) {

            existingSources.forEach(
                    value -> {

                        String source =
                                value.asText("")
                                        .trim();

                        if (!source.isEmpty()) {
                            sources.add(
                                    source
                            );
                        }
                    });
        }

        addSources(
                sources,
                existing
        );

        addSources(
                sources,
                incoming
        );

        ArrayNode sourceArray =
                objectMapper
                        .createArrayNode();

        sources.forEach(
                sourceArray::add
        );

        if (!sourceArray.equals(
                existingSources
        )) {

            existing.set(
                    "sources",
                    sourceArray
            );

            changed = true;
        }

        return changed;
    }

    private boolean sourcePresent(
            JsonNode row,
            String source
    ) {

        String direct =
                text(
                        row,
                        "source"
                );

        String from =
                text(
                        row,
                        "fromSource"
                );

        String to =
                text(
                        row,
                        "toSource"
                );

        if (
                source.equals(direct)
                        || source.equals(from)
                        || source.equals(to)
        ) {
            return true;
        }

        JsonNode sources =
                row.path("sources");

        if (sources.isArray()) {

            for (
                    JsonNode value
                    : sources
            ) {

                if (
                        source.equals(
                                value.asText("")
                        )
                ) {
                    return true;
                }
            }
        }

        return false;
    }

    private void addSources(
            Set<String> sources,
            JsonNode row
    ) {

        for (
                String field
                : new String[]{
                        "source",
                        "fromSource",
                        "toSource"
                }
        ) {

            String value =
                    text(
                            row,
                            field
                    );

            if (value == null
                    || value.isBlank()) {
                continue;
            }

            if ("CROSS_SOURCE"
                    .equals(value)) {
                continue;
            }

            sources.add(
                    value
            );
        }
    }

    private void sortRows(
            ArrayNode rows
    ) {

        List<JsonNode> sorted =
                new ArrayList<>();

        rows.forEach(
                sorted::add
        );

        sorted.sort(
                Comparator
                        .comparing(
                                (JsonNode row) ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "detectedAt"
                                                )
                                        )
                        )
                        .thenComparing(
                                row ->
                                        valueOrEmpty(
                                                text(
                                                        row,
                                                        "uid"
                                                )
                                        )
                        )
        );

        rows.removeAll();

        sorted.forEach(
                rows::add
        );
    }

    private String movementKey(
            JsonNode row
    ) {

        return movementKey(
                valueOrEmpty(
                        text(
                                row,
                                "uid"
                        )
                ),
                number(
                        row,
                        "fromServer",
                        0
                ),
                number(
                        row,
                        "toServer",
                        0
                )
        );
    }

    private String movementKey(
            String uid,
            long fromServer,
            long toServer
    ) {

        return uid
                + "|"
                + fromServer
                + "|"
                + toServer;
    }

    private String movementPath(
            LocalDate date
    ) {

        return "database-output/power/movement/"
                + date
                + ".json";
    }

    private void persistDirtyPaths()
            throws IOException {

        ObjectNode root =
                objectMapper
                        .createObjectNode();

        root.put(
                "updatedAt",
                Instant.now()
                        .toString()
        );

        ArrayNode paths =
                root.putArray(
                        "paths"
                );

        dirtyPaths
                .stream()
                .sorted()
                .forEach(
                        paths::add
                );

        storage.writeRuntime(
                DIRTY_STATE_FILE,
                root
        );
    }

    private Instant instant(
            String value,
            Instant fallback
    ) {

        if (value == null
                || value.isBlank()) {
            return fallback;
        }

        try {
            return Instant.parse(value);
        }
        catch (Exception ignored) {
            return fallback;
        }
    }

    private String text(
            JsonNode node,
            String field
    ) {

        JsonNode value =
                node == null
                        ? null
                        : node.get(field);

        if (value == null
                || value.isNull()) {
            return null;
        }

        String result =
                value.isString()
                        ? value.stringValue()
                        : value.asText("");

        return result == null
                || result.trim().isEmpty()
                ? null
                : result.trim();
    }

    private long number(
            JsonNode node,
            String field,
            long defaultValue
    ) {

        JsonNode value =
                node == null
                        ? null
                        : node.get(field);

        if (value == null
                || value.isNull()) {
            return defaultValue;
        }

        if (value.isNumber()) {
            return value.longValue();
        }

        try {

            return Long.parseLong(
                    value.asText("")
            );

        }
        catch (Exception ignored) {

            return defaultValue;
        }
    }

    private String valueOrEmpty(
            String value
    ) {

        return value == null
                ? ""
                : value;
    }

    private static final class HistoryDocument {

        private final String path;
        private final LocalDate date;
        private final ObjectNode root;
        private final ArrayNode rows;

        private boolean changed;

        private HistoryDocument(
                String path,
                LocalDate date,
                ObjectNode root,
                ArrayNode rows
        ) {
            this.path = path;
            this.date = date;
            this.root = root;
            this.rows = rows;
        }
    }

    private record ExistingMovement(
            HistoryDocument document,
            ObjectNode row
    ) {
    }

    public record MergeResult(
            int detectedCount,
            int addedCount,
            int updatedCount,
            Set<String> touchedPaths
    ) {
    }
}