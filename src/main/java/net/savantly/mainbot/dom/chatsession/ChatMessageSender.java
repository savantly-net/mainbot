package net.savantly.mainbot.dom.chatsession;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;

import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import net.savantly.mainbot.dom.chatmessage.AiResponseMessage;
import net.savantly.mainbot.dom.chatmessage.ResponseMessageDocRef;
import net.savantly.mainbot.dom.documents.DocumentQuery;
import net.savantly.mainbot.dom.documents.DocumentSearchResult;
import net.savantly.mainbot.dom.documents.DocumentService;
import net.savantly.mainbot.dom.promptTemplate.PromptParser;
import net.savantly.mainbot.dom.userchatsession.UserChatSession;
import net.savantly.mainbot.dom.userchatsessionmemory.UserChatSessionMemories;
import net.savantly.mainbot.service.languagetools.LanguageTools;

@RequiredArgsConstructor
@Slf4j
public class ChatMessageSender {

    private final ChatSessionConfigurationProperties config;
    private final LanguageTools chat;
    private final UserChatSessionMemories userSessionMemories;
    private final DocumentService documentService;

    private PromptParser promptParser = new PromptParser();

    @Transactional
    public AiResponseMessage sendMessage(String requestId, UserChatSession userChatSession, String userInput) {

        var rephrasedQuestion = rephraseQuestion(userChatSession, userInput);

        var query = new DocumentQuery()
                .setText(rephrasedQuestion)
                .setMaxResults(config.getMaxDocResults())
                .setMinScore(config.getMinDocScore());

        var relevantDocs = documentService.search(query, userChatSession.getNamespace());
        var docTexts = relevantDocs.stream().map(d -> d.getText()).toList();

        var aiResponse = answerQuestion(docTexts, rephrasedQuestion);

        List<ResponseMessageDocRef> docsReferenced = enrichDocRefs(relevantDocs, userChatSession.getNamespace());

        var summary = extractSummary(aiResponse);
        var suggestedQuestions = generateFollowUpQuestions(rephrasedQuestion, summary);

        var aiMessage = new AiResponseMessage()
                .setId(requestId)
                .setAiMessage(aiResponse)
                .setSummary(summary)
                .setConfidenceScore(calculateConfidence(relevantDocs))
                .setCategory(detectCategory(rephrasedQuestion))
                .setSuggestedQuestions(suggestedQuestions)
                .setDocRefs(docsReferenced);

        log.debug("AI Message: {}", aiMessage);
        return aiMessage;
    }

    private String rephraseQuestion(UserChatSession userChatSession, String userInput) {
        var memories = userSessionMemories.getSummarizedMemories(userChatSession.getId());

        if (memories.isEmpty() || !config.getPrompts().isRephraseEnabled()) {
            return userInput;
        }

        var templateValues = new HashMap<String, Object>();
        templateValues.put("messages", memories);
        templateValues.put("question", userInput);

        var prompt = promptParser.parse(config.getPrompts().getRephraseQuestion(), templateValues);

        return chat.completion(prompt);
    }

    private String answerQuestion(List<String> docTexts, String rephrasedQuestion) {
        var templateValues = new HashMap<String, Object>();
        templateValues.put("question", rephrasedQuestion);
        templateValues.put("context", docTexts);

        var prompt = promptParser.parse(config.getPrompts().getAnswerQuestion(), templateValues);

        return chat.completion(prompt);
    }

    private List<ResponseMessageDocRef> enrichDocRefs(List<DocumentSearchResult> docs, String namespace) {
        return docs.stream().map(d -> {
            String title = d.getMetadata().getOrDefault("title",
                    d.getMetadata().getOrDefault("source", "Reference"));
            String snippet = d.getText().length() > 200
                    ? d.getText().substring(0, 200) + "..."
                    : d.getText();

            return new ResponseMessageDocRef()
                    .setDocId(d.getEmbeddingId())
                    .setNamespace(namespace)
                    .setTitle(title)
                    .setSnippet(snippet)
                    .setScore(d.getScore())
                    .setMetadata(d.getMetadata());
        }).toList();
    }

    private Double calculateConfidence(List<DocumentSearchResult> docs) {
        if (docs.isEmpty()) {
            return 0.3;
        }
        return docs.stream()
                .mapToDouble(DocumentSearchResult::getScore)
                .average()
                .orElse(0.5);
    }

    private String extractSummary(String aiResponse) {
        if (aiResponse == null || aiResponse.isBlank()) {
            return null;
        }
        // Take the first meaningful line as summary (skip markdown headings)
        var lines = aiResponse.split("\n");
        for (String line : lines) {
            var trimmed = line.trim();
            if (!trimmed.isEmpty() && !trimmed.startsWith("#") && !trimmed.startsWith("---")) {
                return trimmed.length() > 200 ? trimmed.substring(0, 200) + "..." : trimmed;
            }
        }
        return aiResponse.length() > 200 ? aiResponse.substring(0, 200) + "..." : aiResponse;
    }

    private String detectCategory(String question) {
        var q = question.toLowerCase();
        if (q.matches(".*\\b(code|api|function|class|method|error|bug|exception|debug)\\b.*")) {
            return "technical";
        } else if (q.matches(".*\\b(how to|tutorial|guide|step|example|install|setup)\\b.*")) {
            return "howto";
        } else if (q.matches(".*\\b(what is|define|explain|meaning|concept)\\b.*")) {
            return "concept";
        }
        return "general";
    }

    private List<String> generateFollowUpQuestions(String question, String summary) {
        var followUpPrompt = config.getPrompts().getGenerateFollowUp();
        if (followUpPrompt == null || followUpPrompt.isBlank()) {
            return new ArrayList<>();
        }

        try {
            var templateValues = new HashMap<String, Object>();
            templateValues.put("question", question);
            templateValues.put("summary", summary != null ? summary : "");

            var prompt = promptParser.parse(followUpPrompt, templateValues);
            var result = chat.completion(prompt);

            if (result == null || result.isBlank()) {
                return new ArrayList<>();
            }

            return Arrays.stream(result.split("\n"))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .limit(3)
                    .toList();
        } catch (Exception e) {
            log.warn("Failed to generate follow-up questions: {}", e.getMessage());
            return new ArrayList<>();
        }
    }
}
