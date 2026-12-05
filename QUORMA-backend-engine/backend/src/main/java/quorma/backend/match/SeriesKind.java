package quorma.backend.match;

/** How a series started: a player challenge, matchmaking, or ranked matchmaking (the only one that moves ratings). */
public enum SeriesKind {
    CHALLENGE,
    MATCHMAKING,
    RANKED
}
