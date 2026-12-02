package quorma.backend.friend;

import java.time.Instant;
import java.util.UUID;

public record FriendRequestItem(UUID id, String username , String displayName , String avatar, Instant createdAt ) {

}
