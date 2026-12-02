package quorma.backend.friend;

import java.util.UUID;

import jakarta.persistence.Embeddable;

@Embeddable 
public record UserBlockId(UUID blockerId, UUID blockedId) {

}
