package com.hacademy.datahub.publish;

import com.hacademy.datahub.config.DataHubProperties;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;

@Component
public class GithubRepositoryClient {
    private static final String API = "https://api.github.com";

    private final DataHubProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public GithubRepositoryClient(DataHubProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .build();
    }

    public CommitResult commitFiles(String owner, String repository, String branch,
                                    String message, List<CommitFile> files)
            throws IOException, InterruptedException {
        if (files == null || files.isEmpty()) {
            return new CommitResult(false, null, 0);
        }
        validate(owner, repository, branch);

        String repositoryApi = API + "/repos/" + encode(owner) + "/" + encode(repository);
        JsonNode reference = send("GET", repositoryApi + "/git/ref/heads/" + encode(branch), null);
        String parentCommitSha = requiredText(reference, "object", "sha");

        JsonNode parentCommit = send("GET", repositoryApi + "/git/commits/" + encode(parentCommitSha), null);
        String baseTreeSha = requiredText(parentCommit, "tree", "sha");

        ArrayNode entries = objectMapper.createArrayNode();
        for (CommitFile file : files) {
            ObjectNode blobBody = objectMapper.createObjectNode();
            blobBody.put("content", Base64.getEncoder().encodeToString(file.content()));
            blobBody.put("encoding", "base64");
            String blobSha = send("POST", repositoryApi + "/git/blobs", blobBody)
                    .path("sha").stringValue();
            if (blobSha.isBlank()) throw new IOException("GitHub blob SHA is missing: " + file.path());

            ObjectNode entry = objectMapper.createObjectNode();
            entry.put("path", normalizePath(file.path()));
            entry.put("mode", "100644");
            entry.put("type", "blob");
            entry.put("sha", blobSha);
            entries.add(entry);
        }

        ObjectNode treeBody = objectMapper.createObjectNode();
        treeBody.put("base_tree", baseTreeSha);
        treeBody.set("tree", entries);
        String newTreeSha = send("POST", repositoryApi + "/git/trees", treeBody)
                .path("sha").stringValue();

        ObjectNode commitBody = objectMapper.createObjectNode();
        commitBody.put("message", message);
        commitBody.put("tree", newTreeSha);
        ArrayNode parents = objectMapper.createArrayNode();
        parents.add(parentCommitSha);
        commitBody.set("parents", parents);
        String newCommitSha = send("POST", repositoryApi + "/git/commits", commitBody)
                .path("sha").stringValue();

        ObjectNode updateBody = objectMapper.createObjectNode();
        updateBody.put("sha", newCommitSha);
        updateBody.put("force", false);
        send("PATCH", repositoryApi + "/git/refs/heads/" + encode(branch), updateBody);

        return new CommitResult(true, newCommitSha, files.size());
    }

    private JsonNode send(String method, String url, JsonNode body)
            throws IOException, InterruptedException {
        String token = properties.getGithub().getToken();
        if (token == null || token.isBlank()) {
            throw new IllegalStateException("GitHub token is empty");
        }

        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(45))
                .header("Accept", "application/vnd.github+json")
                .header("Authorization", "Bearer " + token.trim())
                .header("X-GitHub-Api-Version", "2022-11-28");

        if (body == null) {
            request.GET();
        } else {
            request.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        }

        HttpResponse<String> response = httpClient.send(request.build(), HttpResponse.BodyHandlers.ofString());
        JsonNode responseBody = response.body() == null || response.body().isBlank()
                ? objectMapper.createObjectNode()
                : objectMapper.readTree(response.body());

        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            Duration retryAfter = response.headers().firstValue("Retry-After")
                    .map(this::seconds)
                    .orElse(null);
            throw new GithubException(
                    response.statusCode(),
                    retryAfter,
                    responseBody.path("message").stringValue("GitHub request failed")
            );
        }
        return responseBody;
    }

    private void validate(String owner, String repository, String branch) {
        if (owner == null || owner.isBlank()) throw new IllegalStateException("GitHub owner is empty");
        if (repository == null || repository.isBlank()) throw new IllegalStateException("GitHub repository is empty");
        if (branch == null || branch.isBlank()) throw new IllegalStateException("GitHub branch is empty");
    }

    private String requiredText(JsonNode node, String parent, String child) throws IOException {
        String value = node.path(parent).path(child).stringValue();
        if (value.isBlank()) throw new IOException("GitHub response is missing " + parent + "." + child);
        return value;
    }

    private String normalizePath(String path) {
        String value = path == null ? "" : path.replace('\\', '/').replaceAll("^/+|/+$", "");
        if (value.isBlank() || value.contains("../")) throw new IllegalArgumentException("Invalid GitHub path");
        return value;
    }

    private String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private Duration seconds(String value) {
        try {
            return Duration.ofSeconds(Long.parseLong(value));
        } catch (Exception ignored) {
            return null;
        }
    }

    public record CommitFile(String path, byte[] content) {
        public CommitFile {
            if (path == null || path.isBlank()) throw new IllegalArgumentException("Commit path is empty");
            if (content == null) throw new IllegalArgumentException("Commit content is null");
        }
    }

    public record CommitResult(boolean committed, String commitSha, int fileCount) {}

    public static final class GithubException extends RuntimeException {
        private final int status;
        private final Duration retryAfter;

        public GithubException(int status, Duration retryAfter, String message) {
            super(message);
            this.status = status;
            this.retryAfter = retryAfter;
        }

        public int getStatus() {
            return status;
        }

        public Duration getRetryAfter() {
            return retryAfter;
        }
    }
}
