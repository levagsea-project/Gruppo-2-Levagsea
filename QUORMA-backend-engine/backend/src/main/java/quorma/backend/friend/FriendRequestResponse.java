package quorma.backend.friend;

import java.util.List;

public record FriendRequestResponse(List<FriendRequestItem> received, List<FriendRequestItem> sent) {

}
