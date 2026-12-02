package quorma.backend.friend;

import java.util.UUID;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable 
public record FriendshipId(  @Column(name = "user_a_id") UUID userAId,
                             @Column(name = "user_b_id") UUID userBId) {

    /*
      The table requires user_a_id < user_b_id. The UUIDs are compared as text: Java's UUID.compareTo
      orders differently from PostgreSQL, while the canonical lowercase text matches PostgreSQL's order.
    
    */
     public static FriendshipId of(UUID userAId, UUID userBId){
        return userAId.toString().compareTo(userBId.toString()) < 0 ? new FriendshipId(userAId, userBId)
        : new FriendshipId(userBId, userAId);
     }
}
