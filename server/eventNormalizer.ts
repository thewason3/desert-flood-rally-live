import fs from 'node:fs';
import path from 'node:path';
import type { DisasterType, LiveEvent } from '../src/types/events.ts';

export interface TikTokMappingConfig {
  likesThreshold: number;
  likesAction: DisasterType;
  commentCooldownMs: number;
  commentKeywords: Record<string, DisasterType>;
  followAction: DisasterType;
  shareAction: DisasterType;
  allyGiftNames: string[];
  allyGiftAction: DisasterType;
  giftTiers: Array<{
    minCoins: number;
    maxCoins: number;
    action: DisasterType;
    label: string;
  }>;
}

const ALLY_ACTIONS = new Set<DisasterType>([
  'ally_nitro',
  'ally_repair',
  'ally_shield',
  'ally_supercharge',
]);

export class EventNormalizer {
  private config: TikTokMappingConfig;
  private likeAccumulator = 0;
  private lastCommentTs = 0;
  private giftStreakSeen = new Map<string, number>();

  constructor(configPath?: string) {
    const resolved = configPath || path.resolve(process.cwd(), 'config/tiktok-mapping.json');
    this.config = JSON.parse(fs.readFileSync(resolved, 'utf8')) as TikTokMappingConfig;
  }

  public getConfig(): TikTokMappingConfig {
    return this.config;
  }

  public normalizeLike(username: string, likeCount = 1, avatarUrl?: string): LiveEvent | null {
    this.likeAccumulator += Math.max(1, likeCount);
    if (this.likeAccumulator < this.config.likesThreshold) {
      return null;
    }
    this.likeAccumulator = this.likeAccumulator % this.config.likesThreshold;
    const action = this.config.likesAction;
    return this.buildEvent('like', username, action, `${this.config.likesThreshold} Likes → Presión`, avatarUrl, 1);
  }

  public normalizeComment(username: string, comment: string, avatarUrl?: string): LiveEvent | null {
    const now = Date.now();
    if (now - this.lastCommentTs < this.config.commentCooldownMs) {
      return null;
    }
    const lower = comment.toLowerCase();
    for (const [keyword, action] of Object.entries(this.config.commentKeywords)) {
      if (lower.includes(keyword)) {
        this.lastCommentTs = now;
        return this.buildEvent('comment', username, action, `Chat "${keyword.toUpperCase()}"`, avatarUrl, 2, undefined, comment);
      }
    }
    return null;
  }

  public normalizeFollow(username: string, avatarUrl?: string): LiveEvent {
    const action = this.config.followAction;
    return this.buildEvent('follow', username, action, 'Nuevo Follow!', avatarUrl, 5);
  }

  public normalizeShare(username: string, avatarUrl?: string): LiveEvent {
    const action = this.config.shareAction;
    return this.buildEvent('share', username, action, 'Compartió el LIVE!', avatarUrl, 5);
  }

  public normalizeGift(params: {
    username: string;
    giftName: string;
    coinValue: number;
    repeatCount?: number;
    repeatEnd?: boolean;
    giftType?: number;
    streakKey?: string;
    avatarUrl?: string;
  }): LiveEvent | null {
    const repeatCount = Math.max(1, params.repeatCount ?? 1);
    const totalCoins = Math.max(1, params.coinValue) * repeatCount;

    // Handle TikTok gift streaks cleanly (avoid firing duplicate events on every streak tick)
    if (params.giftType === 1 && params.repeatEnd === false) {
      return null;
    }

    if (params.streakKey) {
      const prev = this.giftStreakSeen.get(params.streakKey) ?? 0;
      if (repeatCount <= prev) return null;
      this.giftStreakSeen.set(params.streakKey, repeatCount);
      if (this.giftStreakSeen.size > 300) this.giftStreakSeen.clear();
    }

    const isAllyGift = this.config.allyGiftNames.some(
      (n) => n.toLowerCase() === params.giftName.toLowerCase()
    );

    if (isAllyGift) {
      return this.buildEvent(
        'gift',
        params.username,
        this.config.allyGiftAction,
        `${params.giftName} x${repeatCount}`,
        params.avatarUrl,
        totalCoins,
        params.giftName,
        undefined,
        repeatCount
      );
    }

    let matchedAction: DisasterType = 'lightning';
    let matchedLabel = `${params.giftName} x${repeatCount}`;
    for (const tier of this.config.giftTiers) {
      if (totalCoins >= tier.minCoins && totalCoins <= tier.maxCoins) {
        matchedAction = tier.action;
        matchedLabel = `${params.giftName} (${totalCoins}🪙) → ${tier.label}`;
        break;
      }
    }

    return this.buildEvent(
      'gift',
      params.username,
      matchedAction,
      matchedLabel,
      params.avatarUrl,
      totalCoins,
      params.giftName,
      undefined,
      repeatCount
    );
  }

  private buildEvent(
    source: LiveEvent['source'],
    username: string,
    action: DisasterType,
    label: string,
    avatarUrl?: string,
    coinValue = 1,
    giftName?: string,
    comment?: string,
    repeatCount = 1
  ): LiveEvent {
    return {
      id: `live_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      source,
      username: username || 'Viewer',
      avatarUrl,
      giftName,
      coinValue,
      repeatCount,
      comment,
      action,
      label,
      isAlly: ALLY_ACTIONS.has(action),
    };
  }
}
