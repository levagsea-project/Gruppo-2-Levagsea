package quorma.backend.settings;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** Reads and replaces a player's settings (the {@code user_settings} table, one row per player). */
@Service
public class SettingsService {

    private final JdbcClient jdbc;

    public SettingsService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** The saved settings, or the defaults for a player who never saved. */
    public SettingsResponse get(UUID userId) {
        return jdbc.sql("select music, effects, mute_all, speed, battle_speed, show_hands, confirm_play, reduce_motion,"
                        + " high_contrast, language from user_settings where user_id = :id")
                .param("id", userId)
                .query((rs, n) -> new SettingsResponse(rs.getInt("music"), rs.getInt("effects"), rs.getBoolean("mute_all"),
                        rs.getString("speed"), rs.getInt("battle_speed"), rs.getBoolean("show_hands"),
                        rs.getBoolean("confirm_play"), rs.getBoolean("reduce_motion"), rs.getBoolean("high_contrast"),
                        rs.getString("language")))
                .optional()
                .orElse(SettingsResponse.DEFAULTS);
    }

    /** Replaces every field (creating the row the first time) in one statement, so two saves never mix. */
    public SettingsResponse replace(UUID userId, SettingsRequest r) {
        jdbc.sql("insert into user_settings (user_id, music, effects, mute_all, speed, battle_speed, show_hands,"
                        + " confirm_play, reduce_motion, high_contrast, language)"
                        + " values (:id, :music, :effects, :mute, :speed, :battle, :hands, :confirm, :motion, :contrast, :lang)"
                        + " on conflict (user_id) do update set music = excluded.music, effects = excluded.effects,"
                        + " mute_all = excluded.mute_all, speed = excluded.speed, battle_speed = excluded.battle_speed,"
                        + " show_hands = excluded.show_hands, confirm_play = excluded.confirm_play,"
                        + " reduce_motion = excluded.reduce_motion, high_contrast = excluded.high_contrast,"
                        + " language = excluded.language, updated_at = now()")
                .param("id", userId).param("music", r.music()).param("effects", r.effects())
                .param("mute", r.muteAll()).param("speed", r.speed()).param("battle", r.battleSpeed())
                .param("hands", r.showHands()).param("confirm", r.confirmPlay()).param("motion", r.reduceMotion())
                .param("contrast", r.highContrast()).param("lang", r.language())
                .update();
        return new SettingsResponse(r.music(), r.effects(), r.muteAll(), r.speed(), r.battleSpeed(), r.showHands(),
                r.confirmPlay(), r.reduceMotion(), r.highContrast(), r.language());
    }
}
