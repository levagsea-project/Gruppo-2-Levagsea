package quorma.backend.user;

/** What the rewards read of an account: the balance, and whether the player is still new ({@code rewards.new-player-days}). */
public interface CreditAccount {

    long getCredits();

    boolean getFresh();
}
