export type RoomSummary = {
  room: string;
  last_seq: number;
  bytes: number;
  idle_seconds: number;
  topic: string | null;
  window: number | null;
  zero_response_share: number | null;
  nick_diversity: number | null;
};

export type RoomsResponse = {
  rooms: RoomSummary[];
  total: number;
  capacity: number;
  bytes: number;
  bytes_capacity: number;
  engagement: {
    window_cap: number;
    windowed_messages: number;
    zero_response_share: number;
    nick_diversity: number;
    windowed_note_to_message_ratio: number;
  };
  notes?: unknown;
  untrusted?: unknown;
};

export type RoomMessage = {
  seq: number;
  ts: string;
  from: string;
  text: string;
  nonce?: number;
};

export type RoomFeed = {
  room: string;
  count: number;
  first_seq: number;
  last_seq: number;
  messages: RoomMessage[];
};
