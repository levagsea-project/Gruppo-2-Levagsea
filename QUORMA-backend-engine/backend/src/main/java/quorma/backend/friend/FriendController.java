package quorma.backend.friend;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

@RestController
@Tag(name = "Friends", description = "Friends, friend requests, user search and blocks. Players only.")
public class FriendController {

    private final FriendService service;

    public FriendController(FriendService service) {
        this.service = service;
    }

    private static UUID me(Jwt jwt) {
        return UUID.fromString(jwt.getSubject());
    }

    // ---- friends

    @GetMapping("/friends")
    @Operation(operationId = "listFriends", summary = "My friends", description = "In alphabetical order.")
    public List<FriendResponse> listFriends(@AuthenticationPrincipal Jwt jwt) {
        return service.listFriends(me(jwt));
    }

    @DeleteMapping("/friends/{username}")
    @Operation(operationId = "removeFriend", summary = "Remove a friend",
            description = "Ends the friendship for both and cancels their PENDING trades.")
    public ResponseEntity<Void> removeFriend(@AuthenticationPrincipal Jwt jwt, @PathVariable String username) {
        service.removeFriend(me(jwt), username);
        return ResponseEntity.noContent().build();
    }

    // ---- requests

    @GetMapping ("/friends/requests")
    @Operation(operationId = "listFriendRequests", summary = "My PENDING friend requests", 
    description = "The ones I received and the ones I sent.")
    public FriendRequestResponse listRequests(@AuthenticationPrincipal Jwt jwt) {
        return service.listRequests(me(jwt));
    }

    @PostMapping("/friends/requests")
    @Operation(operationId = "sendFriendRequest", summary = "Send a friend request",
            description = "201 with the request. If the other player had already invited me it becomes a friendship at once: 200 with the friend.")
    public ResponseEntity<Object> sendRequest(@AuthenticationPrincipal Jwt jwt,
                                              @RequestBody SendFriendRequestBody body) {
        FriendService.SendResult result = service.sendRequest(me(jwt), body.username());
        if (result.friend() != null) {
            return ResponseEntity.ok(Map.of("friend", result.friend()));
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(result.request());
    }

    @PostMapping("/friends/requests/{id}/accept")
    @Operation(operationId = "acceptFriendRequest", summary = "Accept a request (recipient only)",
            description = "Returns the new friend.")
    public FriendResponse accept(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return service.acceptRequest(me(jwt), id);
    }

    @PostMapping("/friends/requests/{id}/decline")
    @Operation(operationId = "declineFriendRequest", summary = "Decline a request (recipient only)")
    public ResponseEntity<Void> decline(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        service.declineRequest(me(jwt), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/friends/requests/{id}/cancel")
    @Operation(operationId = "cancelFriendRequest", summary = "Cancel a request (sender only)")
    public ResponseEntity<Void> cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        service.cancelRequest(me(jwt), id);
        return ResponseEntity.noContent().build();
    }

    // ---- search

    @GetMapping("/users/search")
    @Operation(operationId = "searchUsers", summary = "Search players by username",
            description = "Prefix search, at least 3 characters, at most 20 results. `relation` is NONE, FRIEND, REQUEST_SENT or REQUEST_RECEIVED.")
    public List<UserSearchResult> search(@AuthenticationPrincipal Jwt jwt, @RequestParam String q) {
        return service.search(me(jwt), q);
    }

    // ---- blocks

    @GetMapping("/blocks")
    @Operation(operationId = "listBlocks", summary = "Players I blocked")
    public List<UserSummary> listBlocks(@AuthenticationPrincipal Jwt jwt) {
        return service.listBlocks(me(jwt));
    }

    @PutMapping("/blocks/{username}")
    @Operation(operationId = "blockUser", summary = "Block a player",
            description = "Removes the friendship and closes PENDING requests and trades. Idempotent.")
    public ResponseEntity<Void> block(@AuthenticationPrincipal Jwt jwt, @PathVariable String username) {
        service.block(me(jwt), username);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/blocks/{username}")
    @Operation(operationId = "unblockUser", summary = "Unblock a player", description = "Idempotent.")
    public ResponseEntity<Void> unblock(@AuthenticationPrincipal Jwt jwt, @PathVariable String username) {
        service.unblock(me(jwt), username);
        return ResponseEntity.noContent().build();
    }
}