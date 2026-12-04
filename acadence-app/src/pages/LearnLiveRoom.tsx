import { useCallback } from "react";

import {
  AudioConference,
  LiveKitRoom,
  StartAudio,
  VideoConference,
} from "@livekit/components-react";

import "@livekit/components-styles";

import "./learn.css";
import "./learn-live.css";

export type LearnLiveMode =
  | "conference"
  | "broadcast"
  | "audio"
  | "podcast";

export interface LearnLiveRoomProps {
  token: string;
  serverUrl: string;
  title: string;
  mode: LearnLiveMode;
  canPublish: boolean;
  onLeave: () => void;
  onError: (message: string) => void;
}

export default function LearnLiveRoom({
  token,
  serverUrl,
  title,
  mode,
  canPublish,
  onLeave,
  onError,
}: LearnLiveRoomProps) {
  const handleError = useCallback(
    (error: Error) => {
      onError(
        error.message || "The classroom connection failed.",
      );
    },
    [onError],
  );

  const audioOnly =
    mode === "audio" || mode === "podcast";

  const readOnly = !canPublish;

  const description =
    mode === "broadcast"
      ? canPublish
        ? "You are presenting to the live audience."
        : "You are watching the live broadcast."
      : mode === "podcast"
        ? canPublish
          ? "Podcast host mode. Your microphone is enabled."
          : "Podcast listener mode."
        : mode === "audio"
          ? "Audio classroom. Participants can communicate by microphone."
          : "Interactive classroom with audio, video and permitted screen sharing.";

  return (
    <section
      className={`learn-live-room ${
        readOnly ? "learn-live-room-readonly" : ""
      }`}
    >
      <div className="learn-live-room-heading">
        <div>
          <span className="learn-live-room-kicker">
            ARQLIQUE LEARN · LIVE
          </span>

          <h2>{title}</h2>

          <p>{description}</p>
        </div>

        <button
          type="button"
          className="learn-button learn-button-secondary"
          onClick={onLeave}
        >
          Leave classroom
        </button>
      </div>

      <LiveKitRoom
        token={token}
        serverUrl={serverUrl}
        connect={true}
        audio={canPublish}
        video={canPublish && !audioOnly}
        onDisconnected={onLeave}
        onError={handleError}
        data-lk-theme="default"
        className="learn-livekit-room"
      >
        <StartAudio label="Enable classroom audio" />

        {audioOnly ? (
          <AudioConference />
        ) : (
          <VideoConference />
        )}
      </LiveKitRoom>
    </section>
  );
}