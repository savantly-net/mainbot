# Design: Chatbot Professional Upgrade

> Feature: chatbot-professional-upgrade
> Plan Reference: `docs/01-plan/features/chatbot-professional-upgrade.plan.md`
> Created: 2026-03-29
> Status: Draft

---

## 1. Architecture Overview

### Target Architecture

```
[Browser]
    |
    ├── POST /api/chat/session ──────→ [ChatApi] ─→ [ChatSession] ─→ [ChatMessageSender]
    │                                                                        |
    │                                                   +-------------------+-------------------+
    │                                                   |                   |                   |
    │                                             [LanguageTools]    [DocumentService]   [SessionMemories]
    │                                             (LangChain4J)      (RAG Search)        (History)
    │                                                   |
    │                                            ┌──────┴──────┐
    │                                            │ answerQuestion │
    │                                            │ (structured)   │
    │                                            └──────┬──────┘
    │                                                   │
    │                                            ┌──────┴──────────┐
    │                                            │ generateFollowUp │
    │                                            │ (suggested Qs)   │
    │                                            └─────────────────┘
    │
    ├── GET  /api/chat/stream (SSE) ──→ [ChatStreamApi] ─→ [StreamingChatSession]
    │
    └── [Professional Chat UI]
         ├── Markdown Renderer (marked.js)
         ├── Code Highlighter (highlight.js)
         ├── Source Reference Panel
         ├── Follow-up Question Chips
         └── Typing Indicator
```

---

## 2. Data Model Changes

### 2.1 ChatResponseDto (확장)

```java
// 기존 필드 유지 (하위호환)
@Data
@Accessors(chain = true)
public class ChatResponseDto {
    private String systemMessage;        // 기존
    private String userMessage;          // 기존
    private String aiMessage;            // 기존 (full Markdown response)
    private List<ResponseMessageDocRefDto> docRefs; // 기존

    @JsonFormat(shape = JsonFormat.Shape.STRING, pattern = "yyyy-MM-dd'T'HH:mm:ss.SSSZ")
    private ZonedDateTime created;       // 기존

    // --- 새로 추가 ---
    private String summary;              // AI 응답 1-2줄 요약
    private Double confidenceScore;      // 응답 신뢰도 (0.0~1.0)
    private String category;             // 응답 카테고리 (e.g., "technical", "general", "code")
    private List<String> suggestedQuestions; // 후속 질문 제안 (최대 3개)
    private ResponseMetadata metadata;   // 응답 메타데이터
}
```

### 2.2 ResponseMetadata (신규 DTO)

```java
@Data
@Accessors(chain = true)
public class ResponseMetadata {
    private long responseTimeMs;         // 응답 소요 시간(ms)
    private int sourceCount;             // 참조된 문서 수
    private boolean fromCache;           // 캐시 응답 여부
}
```

### 2.3 ResponseMessageDocRefDto (확장)

```java
@Data
@Accessors(chain = true)
public class ResponseMessageDocRefDto {
    private String id;           // 기존
    private String responseId;   // 기존
    private String docId;        // 기존
    private String type;         // 기존
    private String namespace;    // 기존
    private String url;          // 기존
    private double score;        // 기존
    private Map<String, String> metadata; // 기존

    // --- 새로 추가 ---
    private String title;        // 문서 제목 (metadata에서 추출)
    private String snippet;      // 관련 텍스트 스니펫 (최대 200자)
}
```

### 2.4 AiResponseMessage Entity (확장)

```java
@Entity
public class AiResponseMessage {
    @Id
    private String id;                   // 기존

    @Column(length = 4096)
    private String aiMessage;            // 기존

    @Transient
    private List<ResponseMessageDocRef> docRefs; // 기존

    // --- 새로 추가 ---
    @Column(length = 512)
    private String summary;

    private Double confidenceScore;

    @Column(length = 50)
    private String category;

    @ElementCollection
    @CollectionTable(name = "ai_response_suggested_questions")
    private List<String> suggestedQuestions = new ArrayList<>();
}
```

---

## 3. API Design

### 3.1 기존 API 수정 (하위호환)

#### `POST /api/chat/session`
- Request: 변경 없음 (`ChatRequestDto`)
- Response: `ChatResponseDto` 확장 (새 필드는 nullable, 기존 클라이언트 영향 없음)

```json
{
  "systemMessage": null,
  "userMessage": "Spring Boot에서 트랜잭션 관리는 어떻게 하나요?",
  "aiMessage": "## Spring Boot 트랜잭션 관리\n\n### 1. @Transactional 어노테이션\n...",
  "docRefs": [
    {
      "id": "ref-001",
      "docId": "doc-123",
      "title": "Spring Transaction Management Guide",
      "snippet": "Spring에서 트랜잭션은 @Transactional 어노테이션을 통해 선언적으로 관리할 수 있습니다...",
      "score": 0.92,
      "metadata": { "source": "spring-docs" }
    }
  ],
  "summary": "Spring Boot에서 @Transactional을 사용한 선언적 트랜잭션 관리 방법을 설명합니다.",
  "confidenceScore": 0.88,
  "category": "technical",
  "suggestedQuestions": [
    "트랜잭션 전파 속성에는 어떤 것들이 있나요?",
    "@Transactional의 rollbackFor 옵션은 어떻게 사용하나요?",
    "프로그래밍 방식 트랜잭션과 선언적 트랜잭션의 차이점은?"
  ],
  "metadata": {
    "responseTimeMs": 1250,
    "sourceCount": 3,
    "fromCache": false
  },
  "created": "2026-03-29T15:30:00.000+0900"
}
```

### 3.2 SSE 스트리밍 API (신규)

#### `POST /api/chat/stream`
- Request: `ChatRequestDto` (동일)
- Response: `text/event-stream`

```
event: start
data: {"sessionId":"abc-123","requestId":"req-456"}

event: token
data: {"content":"##"}

event: token
data: {"content":" Spring"}

event: token
data: {"content":" Boot"}

...

event: sources
data: {"docRefs":[{"title":"Spring Docs","snippet":"...","score":0.92}]}

event: suggestions
data: {"suggestedQuestions":["질문1","질문2","질문3"]}

event: metadata
data: {"summary":"요약...","confidenceScore":0.88,"category":"technical","responseTimeMs":1250}

event: done
data: {}
```

---

## 4. Backend Implementation Detail

### 4.1 ChatMessageSender 변경

```java
// ChatMessageSender.java - sendMessage 수정
public AiResponseMessage sendMessage(String requestId, UserChatSession session, String userInput) {
    long startTime = System.currentTimeMillis();

    // 1. 기존: 질문 재구성
    var rephrasedQuestion = rephraseQuestion(session, userInput);

    // 2. 기존: 문서 검색
    var relevantDocs = documentService.search(query, session.getNamespace());

    // 3. 변경: 구조화된 응답 생성 (고도화된 프롬프트)
    var aiResponse = answerQuestionStructured(relevantDocs, rephrasedQuestion);

    // 4. 신규: 후속 질문 생성
    var suggestedQuestions = generateFollowUpQuestions(rephrasedQuestion, aiResponse);

    // 5. 신규: 응답 메타데이터 구성
    long responseTimeMs = System.currentTimeMillis() - startTime;

    // 6. 문서 참조에 스니펫/제목 추가
    List<ResponseMessageDocRef> enrichedDocRefs = enrichDocRefs(relevantDocs);

    return new AiResponseMessage()
        .setId(requestId)
        .setAiMessage(aiResponse)
        .setSummary(extractSummary(aiResponse))
        .setConfidenceScore(calculateConfidence(relevantDocs))
        .setCategory(detectCategory(rephrasedQuestion))
        .setSuggestedQuestions(suggestedQuestions)
        .setDocRefs(enrichedDocRefs);
}
```

### 4.2 프롬프트 고도화 (application.yml)

```yaml
chat:
  session:
    config:
      max-doc-results: 5
      min-doc-score: 0.5
      prompts:
        rephrase-enabled: true
        rephrase-question: |
          ---
          {{messages}}
          ---
          Given the previous messages, rephrase the following question
          with more specificity and context.
          Question: {{question}}

        answer-question: |
          You are an expert assistant. Answer questions using Markdown formatting.

          ## Response Rules:
          1. Use clear headings (##, ###) to structure your answer
          2. Use code blocks with language tags for any code examples
          3. Use bullet points or numbered lists for steps
          4. Bold key terms and concepts
          5. Keep answers concise but comprehensive
          6. If context doesn't contain the answer, provide a general answer
             and note that it's based on general knowledge

          ## Context (from knowledge base):
          {{context}}

          ## Question:
          {{question}}

          ## Answer:

        generate-follow-up: |
          Based on the following question and answer, suggest exactly 3
          follow-up questions the user might want to ask next.
          Return ONLY the questions, one per line, no numbering.

          Question: {{question}}
          Answer summary: {{summary}}
```

### 4.3 신뢰도 점수 계산

```java
// 문서 검색 결과의 평균 score를 기반으로 신뢰도 산출
private Double calculateConfidence(List<DocumentSearchResult> docs) {
    if (docs.isEmpty()) return 0.3; // 문서 없으면 낮은 신뢰도
    return docs.stream()
        .mapToDouble(DocumentSearchResult::getScore)
        .average()
        .orElse(0.5);
}
```

### 4.4 문서 참조 스니펫 추출

```java
private List<ResponseMessageDocRef> enrichDocRefs(List<DocumentSearchResult> docs) {
    return docs.stream().map(d -> {
        String title = d.getMetadata().getOrDefault("title",
            d.getMetadata().getOrDefault("source", "Reference"));
        String snippet = d.getText().length() > 200
            ? d.getText().substring(0, 200) + "..."
            : d.getText();

        return new ResponseMessageDocRef()
            .setDocId(d.getEmbeddingId())
            .setTitle(title)
            .setSnippet(snippet)
            .setScore(d.getScore())
            .setMetadata(d.getMetadata());
    }).toList();
}
```

### 4.5 SSE 스트리밍 엔드포인트

```java
@RestController
@RequestMapping("/api/chat")
public class ChatStreamApi {

    @PostMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamChat(@RequestBody @Validated ChatRequestDto request) {
        SseEmitter emitter = new SseEmitter(60_000L); // 60초 타임아웃

        // 비동기 스트리밍 처리
        CompletableFuture.runAsync(() -> {
            try {
                // start 이벤트
                emitter.send(SseEmitter.event().name("start")
                    .data(Map.of("requestId", requestId)));

                // 토큰 단위 스트리밍 (LangChain4J StreamingChatLanguageModel)
                streamingChat.generate(prompt, new StreamingResponseHandler<>() {
                    @Override
                    public void onNext(String token) {
                        emitter.send(SseEmitter.event().name("token")
                            .data(Map.of("content", token)));
                    }

                    @Override
                    public void onComplete(Response<AiMessage> response) {
                        // sources, suggestions, metadata, done 이벤트 순차 전송
                        emitter.send(SseEmitter.event().name("done").data("{}"));
                        emitter.complete();
                    }
                });
            } catch (Exception e) {
                emitter.completeWithError(e);
            }
        });

        return emitter;
    }
}
```

**LangChain4J 스트리밍 의존성 확인 필요:**
- 현재 `langchain4j-open-ai:0.29.0`에 `OpenAiStreamingChatModel` 포함 여부 확인
- 없으면 `build.gradle`에 추가: `implementation 'dev.langchain4j:langchain4j-open-ai:0.29.0'` (이미 존재)

---

## 5. Frontend Design

### 5.1 기술 스택

| Component | Choice | Reason |
|-----------|--------|--------|
| CSS | Tailwind CSS (CDN) | 빌드 파이프라인 불필요, 빠른 프로토타이핑 |
| Markdown | marked.js (CDN) | 경량, 빠른 파싱 |
| Code Highlight | highlight.js (CDN) | 다양한 언어 지원 |
| JS | Vanilla JS (ES6+) | 외부 프레임워크 의존 없음, Thymeleaf 호환 |

### 5.2 페이지 레이아웃

```
┌─────────────────────────────────────────────────────────┐
│  [Logo] mainbot                          [New Chat] [?] │  ← Header
├────────────────┬────────────────────────────────────────┤
│                │                                        │
│  Chat History  │     Chat Area                          │
│  ┌──────────┐  │     ┌────────────────────────────┐     │
│  │ Session 1 │  │     │ 🤖 AI Response             │     │
│  │ Session 2 │  │     │ ## Heading                  │     │
│  │ Session 3 │  │     │ - point 1                   │     │
│  │           │  │     │ - point 2                   │     │
│  │           │  │     │ ```java                     │     │
│  │           │  │     │ code block                  │     │
│  │           │  │     │ ```                         │     │
│  │           │  │     │                             │     │
│  │           │  │     │ 📚 Sources [3]              │     │
│  │           │  │     │ ┌─ Spring Docs (92%) ─────┐ │     │
│  │           │  │     │ │ snippet text...          │ │     │
│  │           │  │     │ └─────────────────────────┘ │     │
│  │           │  │     │                             │     │
│  │           │  │     │ 💡 Related Questions:       │     │
│  │           │  │     │ [Chip 1] [Chip 2] [Chip 3]  │     │
│  │           │  │     └────────────────────────────┘     │
│  │           │  │                                        │
│  └──────────┘  │  ┌────────────────────────────────┐     │
│                │  │ 💬 Ask a question...    [Send]  │     │
│                │  └────────────────────────────────┘     │
└────────────────┴────────────────────────────────────────┘
```

### 5.3 UI 컴포넌트 명세

#### Message Bubble (AI 응답)

```html
<div class="ai-message bg-white rounded-lg shadow-sm p-6 mb-4">
  <!-- Markdown 렌더링 영역 -->
  <div class="prose prose-sm max-w-none" id="ai-content">
    <!-- marked.js가 렌더링한 HTML -->
  </div>

  <!-- 신뢰도 배지 -->
  <div class="flex items-center gap-2 mt-3 text-sm text-gray-500">
    <span class="confidence-badge bg-green-100 text-green-800 px-2 py-0.5 rounded">
      신뢰도 88%
    </span>
    <span class="category-badge bg-blue-100 text-blue-800 px-2 py-0.5 rounded">
      technical
    </span>
  </div>

  <!-- 참조 문서 섹션 -->
  <div class="sources-section mt-4 border-t pt-3">
    <button class="text-sm font-medium text-gray-600" onclick="toggleSources()">
      📚 Sources (3)
    </button>
    <div class="sources-list hidden mt-2 space-y-2">
      <!-- 각 문서 참조 카드 -->
      <div class="source-card bg-gray-50 rounded p-3">
        <div class="flex justify-between items-center">
          <span class="font-medium text-sm">Spring Transaction Guide</span>
          <div class="score-bar w-16 h-2 bg-gray-200 rounded">
            <div class="h-full bg-green-500 rounded" style="width:92%"></div>
          </div>
        </div>
        <p class="text-xs text-gray-500 mt-1">snippet text...</p>
      </div>
    </div>
  </div>

  <!-- 후속 질문 칩 -->
  <div class="suggested-questions mt-4 flex flex-wrap gap-2">
    <button class="chip bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-full text-sm
                   hover:bg-indigo-100 transition" onclick="askQuestion(this.textContent)">
      트랜잭션 전파 속성에는 어떤 것들이 있나요?
    </button>
    <!-- ... more chips -->
  </div>
</div>
```

#### Typing Indicator (스트리밍 중)

```html
<div class="typing-indicator flex items-center gap-1 p-3">
  <div class="dot w-2 h-2 bg-gray-400 rounded-full animate-bounce"></div>
  <div class="dot w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-100"></div>
  <div class="dot w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-200"></div>
</div>
```

### 5.4 스트리밍 JS 클라이언트

```javascript
async function sendMessageStream(sessionId, message) {
  showTypingIndicator();
  const msgContainer = createMessageBubble();

  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, message })
  });

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value, { stream: true });
    // SSE 이벤트 파싱
    for (const event of parseSSE(chunk)) {
      switch (event.type) {
        case 'token':
          fullText += event.data.content;
          msgContainer.innerHTML = marked.parse(fullText);
          hljs.highlightAll();
          break;
        case 'sources':
          renderSources(msgContainer, event.data.docRefs);
          break;
        case 'suggestions':
          renderSuggestions(msgContainer, event.data.suggestedQuestions);
          break;
        case 'metadata':
          renderMetadata(msgContainer, event.data);
          break;
        case 'done':
          hideTypingIndicator();
          break;
      }
    }
  }
}
```

---

## 6. File Change Map

### Modified Files

| File | Changes |
|------|---------|
| `ChatResponseDto.java` | + summary, confidenceScore, category, suggestedQuestions, metadata 필드 |
| `AiResponseMessage.java` | + summary, confidenceScore, category, suggestedQuestions 필드 |
| `AiResponseMessageDto.java` | + summary, confidenceScore, category, suggestedQuestions 필드 |
| `ResponseMessageDocRef.java` | + title, snippet 필드 |
| `ResponseMessageDocRefDto.java` | + title, snippet 필드 |
| `ChatMessageSender.java` | + enrichDocRefs(), generateFollowUpQuestions(), calculateConfidence(), detectCategory() 메서드 |
| `ChatSession.java` | sendMessage()에서 새 필드를 ChatResponseDto에 매핑 |
| `ChatSessionConfigurationProperties.java` | + generateFollowUp 프롬프트 추가 |
| `application.yml` | answer-question, generate-follow-up 프롬프트 고도화 |
| `index.html` | 전문적 채팅 UI로 전면 교체 (Thymeleaf 템플릿) |

### New Files

| File | Purpose |
|------|---------|
| `ResponseMetadata.java` | 응답 메타데이터 DTO (dom/chatmessage/) |
| `ChatStreamApi.java` | SSE 스트리밍 엔드포인트 (api/) |
| `StreamingChatSession.java` | 스트리밍 채팅 세션 로직 (dom/chatsession/) |
| `static/js/chat.js` | 채팅 UI JavaScript |
| `static/css/chat.css` | 추가 커스텀 스타일 (Tailwind 보완) |

### No Changes Required

| File | Reason |
|------|--------|
| `ChatRequestDto.java` | 요청 구조 변경 없음 |
| `ChatApi.java` | 기존 엔드포인트 시그니처 유지 (DTO만 확장) |
| `DocumentService.java` | 검색 인터페이스 변경 없음 |
| `LanguageTools.java` | 기존 completion() 메서드 활용 |

---

## 7. Implementation Order

```
Phase 1: Backend Core (응답 구조 고도화)
  ├── 1.1 ResponseMetadata.java 생성
  ├── 1.2 ResponseMessageDocRef + Dto에 title, snippet 추가
  ├── 1.3 AiResponseMessage + Dto에 summary, confidence, category, suggestedQuestions 추가
  ├── 1.4 ChatResponseDto 확장
  ├── 1.5 ChatSessionConfigurationProperties에 generate-follow-up 프롬프트 추가
  ├── 1.6 ChatMessageSender 로직 수정 (enrichDocRefs, generateFollowUp, calculateConfidence)
  ├── 1.7 ChatSession.sendMessage()에서 새 필드 매핑
  └── 1.8 application.yml 프롬프트 고도화

Phase 2: SSE Streaming
  ├── 2.1 build.gradle webflux 확인 (SseEmitter는 spring-web에 포함)
  ├── 2.2 StreamingChatSession.java 생성
  └── 2.3 ChatStreamApi.java 생성

Phase 3: Professional Chat UI
  ├── 3.1 static/js/chat.js 생성
  ├── 3.2 static/css/chat.css 생성
  ├── 3.3 index.html 전면 교체 (Tailwind + marked.js + highlight.js CDN)
  └── 3.4 SSE 클라이언트 연동

Phase 4: Context Enhancement
  ├── 4.1 세션 메모리 요약 로직 개선
  └── 4.2 대화 히스토리 UI 연동
```

---

## 8. Testing Strategy

| Test Type | Target | Method |
|-----------|--------|--------|
| Unit Test | ChatMessageSender (enrichDocRefs, calculateConfidence) | JUnit 5 + Mockito |
| Unit Test | ResponseMetadata DTO | Simple assertion |
| Integration Test | POST /api/chat/session (확장된 응답 검증) | Spring MockMvc |
| Integration Test | POST /api/chat/stream (SSE 이벤트 검증) | WebTestClient |
| Manual Test | 채팅 UI 렌더링, Markdown, 코드 하이라이트 | 브라우저 테스트 |
| Manual Test | 후속 질문 칩 클릭 → 새 질문 전송 | 브라우저 테스트 |

---

## 9. Backward Compatibility

| Concern | Strategy |
|---------|----------|
| 기존 ChatResponseDto 소비자 | 새 필드는 모두 nullable, 기존 필드 유지 |
| 기존 /api/chat/session 엔드포인트 | 동작 동일, 응답에 추가 필드만 포함 |
| Jackson 역직렬화 | @JsonInclude(NON_NULL) 적용으로 null 필드 생략 가능 |
| 프론트엔드 | index.html 교체이나 API 계약은 동일 |
