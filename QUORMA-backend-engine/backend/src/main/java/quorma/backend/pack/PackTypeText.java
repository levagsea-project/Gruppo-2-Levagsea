package quorma.backend.pack;

import jakarta.persistence.*;
import java.io.Serializable;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

/** The name of a pack type in one language (V8 {@code pack_type_texts}). */
@Entity
@Table(name = "pack_type_texts")
@IdClass(PackTypeText.Key.class)
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PackTypeText {

    public record Key(String packTypeCode, String locale) implements Serializable {
    }

    @Id
    private String packTypeCode;

    @Id
    private String locale;

    @Setter
    private String name;

    @UpdateTimestamp
    private Instant updatedAt;

    public PackTypeText(String packTypeCode, String locale, String name) {
        this.packTypeCode = packTypeCode;
        this.locale = locale;
        this.name = name;
    }
}
