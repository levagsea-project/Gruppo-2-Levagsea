package quorma.backend.friend;

/** relation: NONE, FRIEND, REQUEST_SENT or REQUEST_RECEIVED. */
public record UserSearchResult(String username, String displayName, String avatar, String relation) {

}
