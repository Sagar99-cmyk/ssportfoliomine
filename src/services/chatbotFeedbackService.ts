export interface ChatbotFeedbackItem {
  id: string;
  sessionKey?: string;
  userQuestion: string;
  botReply: string;
  rating: 'helpful' | 'unhelpful';
  correctionText?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  reviewedAt?: string;
}

export interface ApprovedKnowledgeEntry {
  id: string;
  question: string;
  answer: string;
  approvedAt: string;
}

class ChatbotFeedbackService {
  private feedback: ChatbotFeedbackItem[] = [];
  private approvedKnowledge: ApprovedKnowledgeEntry[] = [];

  addFeedback(input: {
    sessionKey?: string;
    userQuestion: string;
    botReply: string;
    rating: 'helpful' | 'unhelpful';
    correctionText?: string;
  }): ChatbotFeedbackItem {
    const item: ChatbotFeedbackItem = {
      id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      sessionKey: input.sessionKey,
      userQuestion: input.userQuestion.trim(),
      botReply: input.botReply.trim(),
      rating: input.rating,
      correctionText: input.correctionText?.trim() || undefined,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    this.feedback.unshift(item);
    if (this.feedback.length > 200) this.feedback.pop();
    return item;
  }

  listFeedback(status?: 'pending' | 'approved' | 'rejected'): ChatbotFeedbackItem[] {
    if (!status) return this.feedback;
    return this.feedback.filter((f) => f.status === status);
  }

  approveFeedback(id: string, editedAnswer?: string): { item: ChatbotFeedbackItem; knowledge: ApprovedKnowledgeEntry } | null {
    const item = this.feedback.find((f) => f.id === id);
    if (!item) return null;

    item.status = 'approved';
    item.reviewedAt = new Date().toISOString();

    const answer = (editedAnswer || item.correctionText || item.botReply).trim();
    const knowledge: ApprovedKnowledgeEntry = {
      id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      question: item.userQuestion,
      answer,
      approvedAt: item.reviewedAt,
    };
    this.approvedKnowledge.unshift(knowledge);
    if (this.approvedKnowledge.length > 200) this.approvedKnowledge.pop();

    return { item, knowledge };
  }

  rejectFeedback(id: string): ChatbotFeedbackItem | null {
    const item = this.feedback.find((f) => f.id === id);
    if (!item) return null;
    item.status = 'rejected';
    item.reviewedAt = new Date().toISOString();
    return item;
  }

  getApprovedKnowledge(): ApprovedKnowledgeEntry[] {
    return this.approvedKnowledge;
  }
}

export const chatbotFeedbackService = new ChatbotFeedbackService();
