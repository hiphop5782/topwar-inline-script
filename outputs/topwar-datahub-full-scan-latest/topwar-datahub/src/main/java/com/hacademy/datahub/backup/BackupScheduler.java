package com.hacademy.datahub.backup;

import com.hacademy.datahub.config.DataHubProperties;
import com.hacademy.datahub.storage.StorageLayout;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Component
public class BackupScheduler {
    private static final Logger log = LoggerFactory.getLogger(BackupScheduler.class);
    private static final DateTimeFormatter NAME_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss");
    private final StorageLayout layout;
    private final DataHubProperties properties;

    public BackupScheduler(StorageLayout layout, DataHubProperties properties) {
        this.layout = layout;
        this.properties = properties;
    }

    @Scheduled(cron = "${topwar.backup.cron:0 0 3 * * *}")
    public void dailyBackup() {
        try {
            createBackup();
            pruneOldBackups();
        } catch (Exception error) {
            log.error("Daily backup failed", error);
        }
    }

    public Path createBackup() throws IOException {
        Path daily = layout.backupRoot().resolve("daily");
        Files.createDirectories(daily);
        String baseName = "topwar-datahub-" + LocalDateTime.now().format(NAME_FORMAT) + ".zip";
        Path temporary = Files.createTempFile(daily, baseName, ".tmp");
        Path target = daily.resolve(baseName);
        try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(temporary))) {
            addDirectory(zip, layout.data(), "data");
            addDirectory(zip, layout.runtime(), "runtime");
        }
        Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
        log.info("Backup created: {}", target);
        return target;
    }

    private void addDirectory(ZipOutputStream zip, Path root, String prefix) throws IOException {
        if (!Files.exists(root)) return;
        try (var paths = Files.walk(root)) {
            for (Path path : paths.filter(Files::isRegularFile).toList()) {
                String entryName = prefix + "/" + root.relativize(path).toString().replace('\\', '/');
                zip.putNextEntry(new ZipEntry(entryName));
                Files.copy(path, zip);
                zip.closeEntry();
            }
        }
    }

    private void pruneOldBackups() throws IOException {
        Path daily = layout.backupRoot().resolve("daily");
        if (!Files.isDirectory(daily)) return;
        try (var paths = Files.list(daily)) {
            List<Path> backups = paths.filter(path -> path.getFileName().toString().endsWith(".zip"))
                    .sorted(Comparator.comparingLong(this::lastModified).reversed()).toList();
            for (Path old : backups.stream().skip(properties.getRetention().getDailyBackups()).toList()) {
                Files.deleteIfExists(old);
            }
        }
    }

    private long lastModified(Path path) {
        try { return Files.getLastModifiedTime(path).toMillis(); }
        catch (IOException ignored) { return Long.MIN_VALUE; }
    }
}
