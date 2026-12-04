package quorma.backend.user;

import java.util.UUID;

/** The credits a player earned with one series: the sum of its ledger rows. */
public interface SeriesCredits {

    UUID getSeriesId();

    Long getCredits();
}
