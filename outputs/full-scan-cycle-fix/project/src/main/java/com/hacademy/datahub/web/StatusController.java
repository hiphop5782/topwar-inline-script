package com.hacademy.datahub.web;

import java.io.IOException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.publish.DirtyRegistry;
import com.hacademy.datahub.publish.MapPublishQueue;
import com.hacademy.datahub.storage.StorageLayout;
import com.hacademy.datahub.service.QuickRewardDispatchService;
import com.hacademy.datahub.service.FullScanDispatchService;
import com.hacademy.datahub.top100.Top100BatchStatusService;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/status")
public class StatusController {

    private final DirtyRegistry dirtyRegistry;
    private final DataHubProperties properties;
    private final MapPublishQueue mapPublishQueue;
    private final Top100BatchStatusService top100StatusService;
    private final StorageLayout storageLayout;
    private final ObjectMapper objectMapper;
    private final QuickRewardDispatchService quickRewardDispatch;
    private final FullScanDispatchService fullScanDispatch;

    public StatusController(
            DirtyRegistry dirtyRegistry,
            DataHubProperties properties,
            MapPublishQueue mapPublishQueue,
            Top100BatchStatusService top100StatusService,
            StorageLayout storageLayout,
            ObjectMapper objectMapper,
            QuickRewardDispatchService quickRewardDispatch,
            FullScanDispatchService fullScanDispatch
    ) {
        this.dirtyRegistry = dirtyRegistry;
        this.properties = properties;
        this.mapPublishQueue = mapPublishQueue;
        this.top100StatusService = top100StatusService;
        this.storageLayout = storageLayout;
        this.objectMapper = objectMapper;
        this.quickRewardDispatch = quickRewardDispatch;
        this.fullScanDispatch = fullScanDispatch;
    }

    @GetMapping
    Map<String, Object> status() throws IOException {
        MapPublishQueue.QueueStatus queueStatus =
                mapPublishQueue.status();

        DataHubProperties.MapPublish mapSettings =
                properties.getGithub()
                        .getDatabase()
                        .getMap();

        Map<String, Object> mapPublish =
                new LinkedHashMap<>();

        mapPublish.put(
                "enabled",
                databaseEnabled()
                        && mapSettings.isEnabled()
        );

        mapPublish.put(
                "pendingServers",
                queueStatus.pendingServers()
        );

        mapPublish.put(
                "firstPendingAt",
                stringOrNull(
                        queueStatus.firstPendingAt()
                )
        );

        mapPublish.put(
                "lastInputAt",
                stringOrNull(
                        queueStatus.lastInputAt()
                )
        );

        mapPublish.put(
                "nextPublishAt",
                stringOrNull(
                        nextPublishAt(
                                queueStatus,
                                mapSettings
                        )
                )
        );

        Map<String, Object> result =
                new LinkedHashMap<>();

        result.put("ok", true);
        result.put("quickRewardDispatch", quickRewardDispatch.status());
        result.put("fullScanDispatch", fullScanDispatch.status());
        result.put(
                "time",
                Instant.now().toString()
        );

        result.put(
                "githubEnabled",
                properties.getGithub().isEnabled()
        );

        result.put(
                "databaseEnabled",
                properties.getGithub()
                        .getDatabase()
                        .isEnabled()
        );

        result.put(
                "dirty",
                dirtyRegistry.snapshot()
        );

        result.put(
                "cityRewards",
                readLocationDatasetStatus(
                        "city-rewards"
                )
        );

        result.put(
                "thieves",
                readLocationDatasetStatus(
                        "thieves"
                )
        );

        result.put(
                "mapPublish",
                mapPublish
        );

        result.put(
                "mapResults",
                readMapResults()
        );

        result.put(
                "top100",
                top100StatusService.status()
        );

        return result;
    }

    private Map<String, Object> readLocationDatasetStatus(
            String dataset
    ) {
        Map<String, Object> result =
                new LinkedHashMap<>();

        DataHubProperties.Destination destination =
                properties.getGithub()
                        .getDestinations()
                        .get(dataset);

        result.put("dataset", dataset);

        result.put(
                "dirty",
                dirtyRegistry.snapshot()
                        .contains(dataset)
        );

        if (destination == null) {
            result.put("ok", false);
            result.put("configured", false);
            result.put(
                    "error",
                    "GitHub destination is not configured"
            );
            return result;
        }

        result.put("configured", true);

        result.put(
                "repository",
                destination.getOwner()
                        + "/"
                        + destination.getRepository()
        );

        result.put(
                "branch",
                destination.getBranch()
        );

        result.put(
                "remotePath",
                destination.getPath()
        );

        result.put(
                "localPath",
                destination.getLocalPath()
        );

        Path file = storageLayout.data()
                .resolve(
                        destination.getLocalPath()
                )
                .normalize();

        if (!file.startsWith(
                storageLayout.data()
        )) {
            result.put("ok", false);
            result.put(
                    "error",
                    "Invalid local data path"
            );
            return result;
        }

        if (!Files.isRegularFile(file)) {
            result.put("ok", true);
            result.put("fileExists", false);
            result.put("count", 0);
            result.put("declaredCount", 0);
            result.put("serverCount", 0);
            result.put("serverIds", List.of());
            result.put(
                    "serverIdsTruncated",
                    false
            );
            result.put(
                    "dataUpdatedAt",
                    null
            );
            result.put(
                    "fileUpdatedAt",
                    null
            );
            result.put("fileSize", 0);
            return result;
        }

        try {
            JsonNode payload =
                    objectMapper.readTree(
                            file.toFile()
                    );

            JsonNode locations =
                    findLocationArray(
                            dataset,
                            payload
                    );

            Set<String> serverIds =
                    new HashSet<>();

            if (locations.isArray()) {
                for (JsonNode location : locations) {
                    String serverId =
                            readServerId(location);

                    if (serverId != null
                            && !serverId.isBlank()) {
                        serverIds.add(serverId);
                    }
                }
            }

            int actualCount =
                    locations.isArray()
                            ? locations.size()
                            : 0;

            int declaredCount =
                    payload.path("count")
                            .intValue(actualCount);

            String dataUpdatedAt =
                    payload.path("updatedAt")
                            .stringValue(null);

            List<String> shownServerIds =
                    serverIds.stream()
                            .sorted(
                                    this::compareServerIds
                            )
                            .limit(30)
                            .toList();

            result.put("ok", true);
            result.put("fileExists", true);
            result.put("count", actualCount);
            result.put(
                    "declaredCount",
                    declaredCount
            );
            result.put(
                    "countMatches",
                    actualCount
                            == declaredCount
            );
            result.put(
                    "serverCount",
                    serverIds.size()
            );
            result.put(
                    "serverIds",
                    shownServerIds
            );
            result.put(
                    "serverIdsTruncated",
                    serverIds.size() > 30
            );
            result.put(
                    "dataUpdatedAt",
                    dataUpdatedAt
            );
            result.put(
                    "fileUpdatedAt",
                    Files.getLastModifiedTime(file)
                            .toInstant()
                            .toString()
            );
            result.put(
                    "fileSize",
                    Files.size(file)
            );

            return result;
        } catch (Exception error) {
            result.put("ok", false);
            result.put("fileExists", true);
            result.put(
                    "error",
                    error.getMessage()
            );
            result.put(
                    "file",
                    file.toString()
            );
            return result;
        }
    }

    private JsonNode findLocationArray(
            String dataset,
            JsonNode payload
    ) {
        JsonNode locations =
                payload.path("locations");

        if (locations.isArray()) {
            return locations;
        }

        if ("thieves".equals(dataset)) {
            JsonNode thieves =
                    payload.path("thieves");

            if (thieves.isArray()) {
                return thieves;
            }
        }

        if ("city-rewards".equals(dataset)) {
            JsonNode rewards =
                    payload.path("rewards");

            if (rewards.isArray()) {
                return rewards;
            }
        }

        return objectMapper.createArrayNode();
    }

    private String readServerId(
            JsonNode location
    ) {
        for (String field : new String[]{
                "serverId",
                "serverNumber",
                "server",
                "worldId"
        }) {
            JsonNode value =
                    location.get(field);

            if (value == null
                    || value.isNull()) {
                continue;
            }

            if (value.isIntegralNumber()) {
                return String.valueOf(
                        value.longValue()
                );
            }

            if (value.isString()) {
                String text =
                        value.stringValue();

                if (text != null
                        && !text.isBlank()) {
                    return text.trim();
                }
            }
        }

        return null;
    }

    private int compareServerIds(
            String left,
            String right
    ) {
        try {
            return Long.compare(
                    Long.parseLong(left),
                    Long.parseLong(right)
            );
        } catch (NumberFormatException ignored) {
            return left.compareTo(right);
        }
    }

    private Map<String, Object> readMapResults() {
        Map<String, Object> result =
                new LinkedHashMap<>();

        Path mapDirectory = storageLayout.data()
                .resolve("map")
                .resolve("servers")
                .normalize();

        if (!Files.isDirectory(
                mapDirectory
        )) {
            result.put("ok", true);
            result.put("dataset", "map");
            result.put("storedServers", 0);
            result.put("totalPlayers", 0);
            result.put("totalMapPlayers", 0);
            result.put("totalAlliances", 0);
            result.put(
                    "latestServerId",
                    null
            );
            result.put("latestPlayers", 0);
            result.put(
                    "latestMapPlayers",
                    0
            );
            result.put(
                    "latestAlliances",
                    0
            );
            result.put(
                    "latestUpdatedAt",
                    null
            );
            result.put(
                    "recentServers",
                    List.of()
            );
            return result;
        }

        try {
            List<MapFileStatus> files;

            try (Stream<Path> paths =
                         Files.list(mapDirectory)) {

                files = paths
                        .filter(
                                Files::isRegularFile
                        )
                        .filter(
                                this::isJsonFile
                        )
                        .map(
                                this::readMapFileStatus
                        )
                        .filter(
                                item -> item != null
                        )
                        .sorted(
                                Comparator.comparing(
                                        MapFileStatus::updatedAt
                                ).reversed()
                        )
                        .toList();
            }

            long totalPlayers =
                    files.stream()
                            .mapToLong(
                                    MapFileStatus::players
                            )
                            .sum();

            long totalMapPlayers =
                    files.stream()
                            .mapToLong(
                                    MapFileStatus::mapPlayers
                            )
                            .sum();

            long totalAlliances =
                    files.stream()
                            .mapToLong(
                                    MapFileStatus::alliances
                            )
                            .sum();

            MapFileStatus latest =
                    files.isEmpty()
                            ? null
                            : files.getFirst();

            List<Map<String, Object>> recentServers =
                    files.stream()
                            .limit(10)
                            .map(
                                    this::toMapStatus
                            )
                            .toList();

            result.put("ok", true);
            result.put("dataset", "map");
            result.put(
                    "storedServers",
                    files.size()
            );
            result.put(
                    "totalPlayers",
                    totalPlayers
            );
            result.put(
                    "totalMapPlayers",
                    totalMapPlayers
            );
            result.put(
                    "totalAlliances",
                    totalAlliances
            );

            result.put(
                    "latestServerId",
                    latest == null
                            ? null
                            : latest.serverId()
            );

            result.put(
                    "latestPlayers",
                    latest == null
                            ? 0
                            : latest.players()
            );

            result.put(
                    "latestMapPlayers",
                    latest == null
                            ? 0
                            : latest.mapPlayers()
            );

            result.put(
                    "latestAlliances",
                    latest == null
                            ? 0
                            : latest.alliances()
            );

            result.put(
                    "latestUpdatedAt",
                    latest == null
                            ? null
                            : latest.updatedAt()
                                    .toString()
            );

            result.put(
                    "recentServers",
                    recentServers
            );

            return result;
        } catch (Exception error) {
            result.put("ok", false);
            result.put("dataset", "map");
            result.put(
                    "error",
                    error.getMessage()
            );
            result.put(
                    "directory",
                    mapDirectory.toString()
            );
            return result;
        }
    }

    private MapFileStatus readMapFileStatus(
            Path file
    ) {
        try {
            JsonNode payload =
                    objectMapper.readTree(
                            file.toFile()
                    );

            JsonNode summary =
                    payload.path("summary");

            int players =
                    payload.path("players")
                            .isArray()
                            ? payload.path("players")
                                    .size()
                            : summary.path("players")
                                    .intValue(0);

            int mapPlayers =
                    summary.path("mapPlayers")
                            .intValue(players);

            int alliances =
                    payload.path("alliances")
                            .isArray()
                            ? payload.path("alliances")
                                    .size()
                            : summary.path("alliances")
                                    .intValue(0);

            String serverId =
                    file.getFileName()
                            .toString()
                            .replaceFirst(
                                    "\\.json$",
                                    ""
                            );

            Instant updatedAt =
                    Files.getLastModifiedTime(file)
                            .toInstant();

            return new MapFileStatus(
                    serverId,
                    players,
                    mapPlayers,
                    alliances,
                    updatedAt,
                    Files.size(file)
            );
        } catch (Exception error) {
            return null;
        }
    }

    private Map<String, Object> toMapStatus(
            MapFileStatus status
    ) {
        Map<String, Object> result =
                new LinkedHashMap<>();

        result.put("dataset", "map");
        result.put(
                "serverId",
                status.serverId()
        );
        result.put(
                "players",
                status.players()
        );
        result.put(
                "mapPlayers",
                status.mapPlayers()
        );
        result.put(
                "alliances",
                status.alliances()
        );
        result.put(
                "updatedAt",
                status.updatedAt()
                        .toString()
        );
        result.put(
                "fileSize",
                status.fileSize()
        );

        return result;
    }

    private boolean isJsonFile(
            Path file
    ) {
        return file.getFileName()
                .toString()
                .toLowerCase()
                .endsWith(".json");
    }

    private boolean databaseEnabled() {
        return properties.getGithub()
                .isEnabled()
                && properties.getGithub()
                        .getDatabase()
                        .isEnabled();
    }

    private Instant nextPublishAt(
            MapPublishQueue.QueueStatus status,
            DataHubProperties.MapPublish settings
    ) {
        Instant intervalAt =
                status.firstPendingAt() == null
                        ? null
                        : status.firstPendingAt()
                                .plus(
                                        settings.getPublishInterval()
                                );

        Instant idleAt =
                status.lastInputAt() == null
                        ? null
                        : status.lastInputAt()
                                .plus(
                                        settings.getIdleFlushDelay()
                                );

        if (intervalAt == null) {
            return idleAt;
        }

        if (idleAt == null) {
            return intervalAt;
        }

        return intervalAt.isBefore(idleAt)
                ? intervalAt
                : idleAt;
    }

    private String stringOrNull(
            Instant value
    ) {
        return value == null
                ? null
                : value.toString();
    }

    private record MapFileStatus(
            String serverId,
            int players,
            int mapPlayers,
            int alliances,
            Instant updatedAt,
            long fileSize
    ) {
    }
}
