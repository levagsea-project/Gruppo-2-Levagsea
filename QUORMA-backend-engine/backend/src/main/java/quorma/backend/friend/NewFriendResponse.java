package quorma.backend.friend;

/** The answer to a request that crossed one of the other player: the two are friends at once. */
public record NewFriendResponse(FriendResponse friend) {
}
