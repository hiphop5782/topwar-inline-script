import com.hacademy.datahub.service.CrossPvpTop100Service;
import com.hacademy.datahub.storage.AtomicJsonStorage;
import com.hacademy.datahub.publish.DirtyRegistry;
import tools.jackson.databind.*;
import tools.jackson.databind.node.*;

public class TruckRepro {
    static final ObjectMapper mapper = new ObjectMapper();
    static void check(boolean pass, String message) {
        if (!pass) throw new AssertionError(message);
        System.out.println("PASS: " + message);
    }
    static ObjectNode truck(long power, String time) {
        ObjectNode payload = mapper.createObjectNode();
        payload.put("version", 1).put("source", "truck-scanner").put("collectedAt", time);
        ObjectNode player = payload.putArray("results").addObject();
        player.put("uid", "1").put("collectedAt", time);
        ObjectNode branch = player.putObject("branches").putObject("air");
        branch.put("power", power).put("totalArmy", 20).put("source", "truck").put("collectedAt", time);
        branch.putArray("formations").addObject().put("totalArmy", 20);
        return payload;
    }
    public static void main(String[] args) throws Exception {
        AtomicJsonStorage storage = new AtomicJsonStorage();
        CrossPvpTop100Service service = new CrossPvpTop100Service(storage, new DirtyRegistry(), mapper);
        service.replace(PowerRepro.payload(true, "navy", 390000000, 100000000, "2026-11-18T00:00:00Z"));
        ObjectNode input = truck(380000000, "2026-11-19T00:00:00Z");
        check(service.mergeTrucks(input) == 1, "partial upload changes one player");
        JsonNode player = storage.data.path("results").get(0);
        check(storage.data.path("results").size() == 100, "other players preserved");
        check(player.path("rank").asInt() == 1 && player.path("rankingPower").asLong() == 390000000, "Cross rank and rankingPower preserved");
        check(player.path("branches").path("navy").path("power").asLong() == 390000000, "other branch preserved");
        check(player.path("branches").path("air").path("power").asLong() == 380000000, "truck branch merged into Cross schema");
        check(storage.data.path("mappedResults").get(0).path("branches").path("air").path("power").asLong() == 380000000, "mappedResults synchronized");
        check(service.mergeTrucks(input) == 0, "identical replay is idempotent");
        service.mergeTrucks(truck(100000000, "2026-11-17T00:00:00Z"));
        check(storage.data.path("results").get(0).path("branches").path("air").path("power").asLong() == 380000000, "older truck snapshot cannot overwrite latest");
        service.mergeTrucks(truck(100000000, "2026-11-21T00:00:00Z"));
        check(storage.data.path("results").get(0).path("branches").path("air").path("power").asLong() == 380000000, "newer weak truck cannot replace stronger formation");
        service.mergeTrucks(truck(400000000, "2026-11-20T00:00:00Z"));
        check(storage.data.path("results").get(0).path("branches").path("air").path("power").asLong() == 400000000, "higher truck power replaces weaker formation");
        check(storage.data.path("mappedResults").get(0).path("branches").path("air").path("power").asLong() == 400000000, "mapped power also retains highest");
        try { service.replace(input); throw new AssertionError("Cross accepted partial upload"); }
        catch (IllegalArgumentException expected) { System.out.println("PASS: Cross endpoint still requires 100 players"); }
        ObjectNode invalid = truck(100000000, "2026-11-20T00:00:00Z");
        ((ObjectNode) invalid.path("results").get(0)).put("uid", "nickname");
        JsonNode before = storage.data.deepCopy();
        try { service.mergeTrucks(invalid); throw new AssertionError("Invalid UID accepted"); }
        catch (IllegalArgumentException expected) { check(storage.data.equals(before), "invalid upload leaves storage unchanged"); }
        AtomicJsonStorage empty = new AtomicJsonStorage();
        new CrossPvpTop100Service(empty, new DirtyRegistry(), mapper).mergeTrucks(input);
        check(empty.data.path("results").size() == 1 && empty.data.path("mappedResults").size() == 1, "truck upload initializes empty dataset");
    }
}
