package quorma.backend.friend;

import java.time.Instant;

public record FriendResponse(String username, String displayName, String avatar , Instant since) {

}
