package net.savantly.mainbot.dom.chatmessage;

import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.annotation.JsonAlias;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Transient;
import lombok.Data;
import lombok.experimental.Accessors;

@Data
@Entity
@Accessors(chain = true)
public class AiResponseMessage {

    @Id
    private String id = java.util.UUID.randomUUID().toString();

    @Column(length = 4096)
    @JsonAlias("ai_message")
    private String aiMessage;

    @Column(length = 512)
    private String summary;

    private Double confidenceScore;

    @Column(length = 50)
    private String category;

    @Transient
    private List<String> suggestedQuestions = new ArrayList<>();

    @Transient
    private List<ResponseMessageDocRef> docRefs = new ArrayList<>();

    @Transient
    public AiResponseMessageDto toDto() {
        AiResponseMessageDto dto = new AiResponseMessageDto()
            .setId(this.getId())
            .setAiMessage(this.getAiMessage())
            .setSummary(this.getSummary())
            .setConfidenceScore(this.getConfidenceScore())
            .setCategory(this.getCategory())
            .setSuggestedQuestions(this.getSuggestedQuestions());
        this.getDocRefs().forEach(docRef -> dto.addDocRef(docRef.toDto()));
        return dto;
    }
}
