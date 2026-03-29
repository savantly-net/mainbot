# Plan: Chatbot Professional Upgrade

> Feature: chatbot-professional-upgrade
> Created: 2026-03-29
> Status: Draft
> Level: Enterprise

---

## 1. Background & Problem Statement

### Current State
- mainbot은 Spring Boot + LangChain4J 기반의 RAG(Retrieval-Augmented Generation) 챗봇 시스템
- 현재 `ChatResponseDto`는 단순한 텍스트 응답(`aiMessage`)과 문서 참조(`docRefs`)만 반환
- 프론트엔드(index.html)는 최소한의 텍스트 기반 UI ("imok" 수준)
- 응답에 구조화된 메타데이터(신뢰도, 카테고리, 소스 요약 등)가 부재
- 프롬프트 템플릿이 기본적이며, 전문적인 도메인 전문가 수준의 응답 생성에 부족

### Problems
1. **응답 품질**: AI 응답이 단순 텍스트로만 제공되어 구조화된 전문적 결과 부족
2. **결과 표현**: 참조 문서의 score/metadata가 사용자에게 의미있게 표시되지 않음
3. **컨텍스트 활용**: 대화 히스토리 기반의 맥락 유지가 기본적 수준
4. **UI/UX**: 프론트엔드가 사실상 없으며, 전문적인 챗봇 인터페이스 부재

---

## 2. Goals

### Primary Goals
- [ ] AI 응답을 구조화된 전문적 포맷으로 고도화 (Markdown, 요약, 소스 인용)
- [ ] 참조 문서 결과를 신뢰도/관련성 기반으로 시각적 표시
- [ ] 대화 맥락 유지 및 후속 질문 제안 기능 추가
- [ ] 전문적인 채팅 UI 구현 (WebSocket 실시간 스트리밍 포함)

### Secondary Goals
- [ ] 응답 품질 피드백 시스템 (좋아요/싫어요)
- [ ] 답변 내 코드 블록 하이라이팅 및 복사 기능
- [ ] 응답 시간 및 토큰 사용량 메타데이터 표시

---

## 3. Scope

### In Scope

#### 3.1 Backend - 응답 구조 고도화
| Item | Description |
|------|-------------|
| 응답 DTO 확장 | `ChatResponseDto`에 구조화된 필드 추가 (요약, 신뢰도 점수, 카테고리, 소스 인용, 후속 질문 제안) |
| 프롬프트 고도화 | answer-question 프롬프트를 전문가 수준으로 개선 (Markdown 포맷, 구조화된 응답 지시) |
| 스트리밍 응답 | SSE(Server-Sent Events) 또는 WebSocket 기반 실시간 토큰 스트리밍 |
| 문서 참조 강화 | `ResponseMessageDocRef`에 텍스트 스니펫, 하이라이트 구간 추가 |
| 후속 질문 생성 | AI가 응답 후 관련 후속 질문 3개를 자동 제안 |

#### 3.2 Frontend - 전문적 채팅 UI
| Item | Description |
|------|-------------|
| 채팅 인터페이스 | 모던 채팅 UI (메시지 버블, 타이핑 인디케이터, 스크롤 관리) |
| Markdown 렌더링 | AI 응답의 Markdown을 HTML로 렌더링 (코드 하이라이트 포함) |
| 소스 패널 | 참조 문서를 사이드 패널 또는 인라인으로 표시 (신뢰도 바 포함) |
| 후속 질문 칩 | 제안된 후속 질문을 클릭 가능한 칩으로 표시 |
| 반응형 디자인 | 모바일/태블릿/데스크탑 대응 |

#### 3.3 대화 맥락 고도화
| Item | Description |
|------|-------------|
| 세션 메모리 강화 | 대화 요약 기반의 장기 맥락 유지 개선 |
| 멀티턴 인식 | 이전 대화 참조 시 명확한 연결 표시 |

### Out of Scope
- 멀티모달 입력 (이미지, 음성)
- 다국어 자동 번역
- 사용자간 대화 공유 기능
- 관리자 대시보드

---

## 4. Technical Analysis

### Current Architecture
```
[Client] --HTTP POST--> [ChatApi] --> [ChatSession] --> [ChatMessageSender]
                                                              |
                                         +--------------------+--------------------+
                                         |                    |                    |
                                   [LanguageTools]     [DocumentService]    [UserChatSessionMemories]
                                   (LangChain4J)       (RAG Search)        (History)
```

### Key Files to Modify
| File | Change |
|------|--------|
| `ChatResponseDto.java` | 구조화된 응답 필드 추가 (summary, confidence, category, suggestedQuestions) |
| `AiResponseMessage.java` | 엔티티에 메타데이터 필드 추가 |
| `ChatMessageSender.java` | 프롬프트 고도화, 후속 질문 생성 로직 추가 |
| `ChatSessionConfigurationProperties.java` | 새 프롬프트 템플릿 추가 |
| `ResponseMessageDocRef.java` | 텍스트 스니펫, 제목 필드 추가 |
| `DocumentSearchResult.java` | 스니펫 추출 로직 추가 |
| `application.yml` | 고도화된 프롬프트 설정 |
| `index.html` | 전문적 채팅 UI로 전면 교체 |
| **New** `ChatStreamApi.java` | SSE 스트리밍 엔드포인트 |

### Technology Stack
| Component | Technology |
|-----------|-----------|
| Backend | Spring Boot 3.x, LangChain4J |
| Streaming | Spring WebFlux SSE (`SseEmitter`) |
| Frontend | Vanilla JS + CSS (경량) 또는 React SPA |
| Markdown | marked.js + highlight.js |
| UI Framework | Tailwind CSS (CDN) |

### Dependencies & Risks
| Risk | Impact | Mitigation |
|------|--------|------------|
| LangChain4J 스트리밍 API 호환성 | High | `StreamingChatLanguageModel` 인터페이스 확인 |
| 프롬프트 변경으로 인한 응답 품질 저하 | Medium | A/B 테스트 프롬프트 비교 |
| 프론트엔드 복잡도 증가 | Medium | 단계적 UI 구현, CDN 기반 경량 접근 |
| 기존 API 호환성 | High | 기존 필드 유지 + 새 필드 추가 방식 (하위호환) |

---

## 5. Implementation Phases

### Phase 1: Backend 응답 구조 고도화 (Core)
1. `ChatResponseDto` 확장 - summary, confidence, category, suggestedQuestions 필드
2. `ResponseMessageDocRefDto` 확장 - title, snippet, highlightedText 필드
3. 프롬프트 템플릿 고도화 - 구조화된 Markdown 응답 생성 지시
4. 후속 질문 자동 생성 로직 (`ChatMessageSender` 확장)

### Phase 2: 스트리밍 응답 지원
1. SSE 엔드포인트 추가 (`/api/chat/stream`)
2. `StreamingChatLanguageModel` 활용한 토큰 단위 스트리밍
3. 스트리밍/비스트리밍 모드 선택 지원

### Phase 3: 전문적 채팅 UI
1. 모던 채팅 인터페이스 (Tailwind CSS)
2. Markdown 렌더링 + 코드 하이라이팅
3. 참조 문서 패널 (신뢰도 점수 바)
4. 후속 질문 칩 UI
5. 타이핑 인디케이터 + 스트리밍 표시

### Phase 4: 대화 맥락 강화
1. 세션 메모리 요약 개선
2. 멀티턴 대화 연결 표시
3. 대화 히스토리 UI

---

## 6. Success Criteria

| Metric | Target |
|--------|--------|
| 응답에 구조화된 메타데이터 포함 | 100% |
| 참조 문서에 스니펫+신뢰도 표시 | 100% |
| 후속 질문 제안 제공 | 매 응답마다 1-3개 |
| 첫 토큰 응답 시간 (스트리밍) | < 1초 |
| 모바일 반응형 지원 | 320px ~ 1920px |
| 기존 API 하위호환성 유지 | 100% |

---

## 7. Timeline Estimate

| Phase | Scope |
|-------|-------|
| Phase 1 | Backend 응답 구조 고도화 |
| Phase 2 | 스트리밍 응답 지원 |
| Phase 3 | 전문적 채팅 UI |
| Phase 4 | 대화 맥락 강화 |
