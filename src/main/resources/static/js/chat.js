const ChatApp = {
    sessionId: null,
    isLoading: false,

    els: {
        messages: document.getElementById('chat-messages'),
        input: document.getElementById('chat-input'),
        sendBtn: document.getElementById('send-btn'),
        newChatBtn: document.getElementById('new-chat-btn'),
        historyList: document.getElementById('history-list'),
        welcomeScreen: document.getElementById('welcome-screen'),
    },

    async init() {
        this.els.sendBtn.addEventListener('click', () => this.sendMessage());
        this.els.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
        this.els.newChatBtn.addEventListener('click', () => this.startNewChat());
        this.els.input.addEventListener('input', () => this.autoResize());

        await this.loadHistory();
    },

    async startNewChat() {
        try {
            const res = await fetch('/api/chat/start', { method: 'POST' });
            if (!res.ok) throw new Error('Failed to start chat');
            const data = await res.json();
            this.sessionId = data.id;
            this.els.messages.innerHTML = '';
            if (this.els.welcomeScreen) this.els.welcomeScreen.classList.add('hidden');
            this.els.input.focus();
            await this.loadHistory();
        } catch (err) {
            console.error('Failed to start chat:', err);
            this.showError('Failed to start a new chat session.');
        }
    },

    async sendMessage() {
        const message = this.els.input.value.trim();
        if (!message || this.isLoading) return;

        if (!this.sessionId) {
            await this.startNewChat();
        }

        this.els.input.value = '';
        this.autoResize();
        this.appendUserMessage(message);
        this.setLoading(true);

        try {
            const res = await fetch('/api/chat/session', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sessionId: this.sessionId, message })
            });

            if (!res.ok) throw new Error('Chat request failed');
            const data = await res.json();
            this.appendAiMessage(data);
        } catch (err) {
            console.error('Chat error:', err);
            this.showError('Failed to get a response. Please try again.');
        } finally {
            this.setLoading(false);
        }
    },

    appendUserMessage(text) {
        const div = document.createElement('div');
        div.className = 'flex justify-end mb-4 message-enter';
        div.innerHTML = `
            <div class="max-w-2xl bg-indigo-600 text-white rounded-2xl rounded-br-sm px-5 py-3 shadow-sm">
                <p class="whitespace-pre-wrap text-sm">${this.escapeHtml(text)}</p>
            </div>`;
        this.els.messages.appendChild(div);
        this.scrollToBottom();
    },

    appendAiMessage(data) {
        const div = document.createElement('div');
        div.className = 'flex justify-start mb-6 message-enter';

        const confidencePercent = data.confidenceScore ? Math.round(data.confidenceScore * 100) : null;
        const confidenceColor = confidencePercent >= 70 ? 'green' : confidencePercent >= 40 ? 'yellow' : 'red';

        let html = `
            <div class="max-w-3xl w-full">
                <div class="bg-white rounded-2xl rounded-bl-sm shadow-sm border border-gray-100 px-6 py-5">
                    <div class="prose prose-sm max-w-none">${marked.parse(data.aiMessage || '')}</div>`;

        // Metadata badges
        if (confidencePercent !== null || data.category) {
            html += `<div class="flex items-center gap-2 mt-4 pt-3 border-t border-gray-100">`;
            if (confidencePercent !== null) {
                html += `<span class="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full bg-${confidenceColor}-50 text-${confidenceColor}-700">
                    <svg class="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
                    ${confidencePercent}%</span>`;
            }
            if (data.category) {
                html += `<span class="text-xs font-medium px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">${this.escapeHtml(data.category)}</span>`;
            }
            if (data.metadata && data.metadata.responseTimeMs) {
                html += `<span class="text-xs text-gray-400 ml-auto">${(data.metadata.responseTimeMs / 1000).toFixed(1)}s</span>`;
            }
            html += `</div>`;
        }

        html += `</div>`;

        // Source references
        if (data.docRefs && data.docRefs.length > 0) {
            html += `
                <div class="mt-3">
                    <button onclick="ChatApp.toggleSources(this)" class="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-700 transition">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/></svg>
                        Sources (${data.docRefs.length})
                        <svg class="w-3 h-3 transform transition-transform source-chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
                    </button>
                    <div class="sources-panel hidden mt-2 space-y-2">`;

            data.docRefs.forEach((ref) => {
                const scorePercent = Math.round(ref.score * 100);
                const barColor = scorePercent >= 70 ? 'bg-green-500' : scorePercent >= 40 ? 'bg-yellow-500' : 'bg-red-500';
                html += `
                    <div class="bg-gray-50 rounded-lg p-3 border border-gray-100">
                        <div class="flex justify-between items-center">
                            <span class="text-sm font-medium text-gray-700">${this.escapeHtml(ref.title || 'Reference')}</span>
                            <div class="flex items-center gap-2">
                                <div class="w-16 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                                    <div class="h-full ${barColor} rounded-full score-bar-fill" style="width:${scorePercent}%"></div>
                                </div>
                                <span class="text-xs text-gray-400">${scorePercent}%</span>
                            </div>
                        </div>
                        ${ref.snippet ? `<p class="text-xs text-gray-500 mt-1.5 line-clamp-2">${this.escapeHtml(ref.snippet)}</p>` : ''}
                    </div>`;
            });

            html += `</div></div>`;
        }

        // Suggested follow-up questions
        if (data.suggestedQuestions && data.suggestedQuestions.length > 0) {
            html += `<div class="mt-3 flex flex-wrap gap-2">`;
            data.suggestedQuestions.forEach((q) => {
                html += `<button onclick="ChatApp.askSuggested(this)" class="text-sm px-3 py-1.5 rounded-full border border-indigo-200 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 transition truncate max-w-xs">${this.escapeHtml(q)}</button>`;
            });
            html += `</div>`;
        }

        html += `</div>`;

        div.innerHTML = html;
        this.els.messages.appendChild(div);

        // Apply syntax highlighting
        div.querySelectorAll('pre code').forEach((block) => {
            hljs.highlightElement(block);
        });

        // Add copy buttons to code blocks
        div.querySelectorAll('pre').forEach((pre) => {
            const btn = document.createElement('button');
            btn.className = 'copy-btn text-xs bg-gray-700 text-gray-300 hover:text-white px-2 py-1 rounded';
            btn.textContent = 'Copy';
            btn.onclick = () => {
                const code = pre.querySelector('code');
                navigator.clipboard.writeText(code.textContent);
                btn.textContent = 'Copied!';
                setTimeout(() => btn.textContent = 'Copy', 2000);
            };
            pre.style.position = 'relative';
            pre.appendChild(btn);
        });

        this.scrollToBottom();
    },

    toggleSources(btn) {
        const panel = btn.nextElementSibling;
        const chevron = btn.querySelector('.source-chevron');
        panel.classList.toggle('hidden');
        chevron.classList.toggle('rotate-180');
    },

    askSuggested(btn) {
        this.els.input.value = btn.textContent;
        this.sendMessage();
    },

    showTypingIndicator() {
        const div = document.createElement('div');
        div.id = 'typing-indicator';
        div.className = 'flex justify-start mb-4 message-enter';
        div.innerHTML = `
            <div class="bg-white rounded-2xl rounded-bl-sm shadow-sm border border-gray-100 px-5 py-4 flex items-center gap-1.5">
                <div class="typing-dot w-2 h-2 bg-gray-400 rounded-full"></div>
                <div class="typing-dot w-2 h-2 bg-gray-400 rounded-full"></div>
                <div class="typing-dot w-2 h-2 bg-gray-400 rounded-full"></div>
            </div>`;
        this.els.messages.appendChild(div);
        this.scrollToBottom();
    },

    hideTypingIndicator() {
        const el = document.getElementById('typing-indicator');
        if (el) el.remove();
    },

    setLoading(loading) {
        this.isLoading = loading;
        this.els.sendBtn.disabled = loading;
        if (loading) {
            this.showTypingIndicator();
        } else {
            this.hideTypingIndicator();
        }
    },

    showError(msg) {
        const div = document.createElement('div');
        div.className = 'flex justify-center mb-4 message-enter';
        div.innerHTML = `<div class="bg-red-50 text-red-600 text-sm rounded-lg px-4 py-2 border border-red-200">${this.escapeHtml(msg)}</div>`;
        this.els.messages.appendChild(div);
        this.scrollToBottom();
    },

    async loadHistory() {
        try {
            const res = await fetch('/api/chat/history');
            if (!res.ok) return;
            const sessions = await res.json();
            this.els.historyList.innerHTML = '';
            sessions.forEach((s) => {
                const item = document.createElement('button');
                item.className = 'sidebar-item w-full text-left px-4 py-2.5 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition truncate';
                item.textContent = s.summaryMessage || s.sessionId || 'Chat';
                item.onclick = () => {
                    this.sessionId = s.sessionId;
                    document.querySelectorAll('.sidebar-item').forEach(i => i.classList.remove('active'));
                    item.classList.add('active');
                };
                this.els.historyList.appendChild(item);
            });
        } catch (err) {
            console.error('Failed to load history:', err);
        }
    },

    autoResize() {
        const el = this.els.input;
        el.style.height = 'auto';
        el.style.height = Math.min(el.scrollHeight, 120) + 'px';
    },

    scrollToBottom() {
        this.els.messages.scrollTo({ top: this.els.messages.scrollHeight, behavior: 'smooth' });
    },

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};

document.addEventListener('DOMContentLoaded', () => ChatApp.init());
