package quorma.backend.admin;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import quorma.backend.catalogue.Faction;

@RestController
@RequestMapping("/admin/catalogue/publications")
@Tag(name = "Admin catalogue history", description = "Who published which snapshot, and when. Admins only (covered by `/admin/**`). The catalogue itself is under `/admin/catalogue`.")
public class AdminPublicationController {

    private final JdbcClient jdbc;

    public AdminPublicationController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    @Operation(operationId = "listCataloguePublications", summary = "Publish history",
            description = "One row per faction and publish, newest first (the append-only audit trail of the pipeline): the snapshot, the one it was based on, where it came from (`seed`, `api`, `batch`), whether an older snapshot was brought back (`reactivated`) and who did it.")
    @ApiResponse(responseCode = "200", description = "A page of publications")
    @Transactional(readOnly = true)
    public AdminPage<AdminPublicationResponse> list(
            @Parameter(description = "Only the publishes of this faction") @RequestParam(name = "faction", required = false) Faction faction,
            @RequestParam(name = "page", defaultValue = "0") int page,
            @Parameter(description = "At most 100") @RequestParam(name = "size", defaultValue = "20") int size) {
        int p = AdminPage.clampPage(page);
        int s = AdminPage.clampSize(size);
        String from = " from snapshot_publications sp join pool_snapshots ps on ps.id = sp.snapshot_id"
                + " join users u on u.id = sp.published_by";
        String where = faction == null ? "" : " where ps.faction = :faction";
        var count = jdbc.sql("select count(*)" + from + where);
        var rows = jdbc.sql("select sp.id, sp.published_at, ps.faction, sp.snapshot_id, ps.version_label,"
                + " sp.based_on_id, sp.source, sp.reactivated, sp.draft_id, sp.published_by,"
                + " u.username as published_by_username, sp.note" + from + where
                + " order by sp.published_at desc, sp.id limit :size offset :offset");
        if (faction != null) {
            count = count.param("faction", faction.name());
            rows = rows.param("faction", faction.name());
        }
        long total = count.query(Long.class).single();
        List<AdminPublicationResponse> items = rows.param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> new AdminPublicationResponse(Sql.uuid(rs, "id"), Sql.instant(rs, "published_at"),
                        rs.getString("faction"), Sql.uuid(rs, "snapshot_id"), rs.getString("version_label"),
                        Sql.uuid(rs, "based_on_id"), rs.getString("source"), rs.getBoolean("reactivated"),
                        Sql.uuid(rs, "draft_id"), Sql.uuid(rs, "published_by"), rs.getString("published_by_username"),
                        rs.getString("note")))
                .list();
        return new AdminPage<>(items, p, s, total);
    }
}
