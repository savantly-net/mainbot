package net.savantly.mainbot.dom.chatmessage;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

import lombok.Data;
import lombok.experimental.Accessors;

@Data
@Accessors(chain = true)
public class AiResponseMessageDto {

    private String id;
    private String aiMessage;
    private String summary;
    private Double confidenceScore;
    private String category;
    private List<String> suggestedQuestions = new ArrayList<>();
    private List<ResponseMessageDocRefDto> docRefs = new ArrayList<>();

    public AiResponseMessageDto addDocRef(ResponseMessageDocRefDto docRef) {
        // 단일 문서 참조를 추가하는 메소드
        this.docRefs.add(docRef);
        return this;
    }

    public AiResponseMessageDto addDocRef(Collection<ResponseMessageDocRefDto> docRefs) {
        // 여러 문서 참조를 한번에 추가하는 메소드
        this.docRefs.addAll(docRefs);
        return this;
    }
}
