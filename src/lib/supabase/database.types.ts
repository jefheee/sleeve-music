export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type LocaleCode = "pt-BR" | "en-US";
export type ThemePreference = "light" | "dark" | "system";
export type DetectedScript = "latin" | "cyrillic" | "cjk" | "arabic" | "mixed";
export type EnrichmentStatus =
  | "pending"
  | "processing"
  | "partial"
  | "complete"
  | "failed";
export type LibrarySourceType = "liked" | "playlist";
export type MutationBatchStatus =
  | "staged"
  | "applying"
  | "applied"
  | "reverted"
  | "failed";
export type SyncJobType =
  | "library_sync"
  | "enrichment"
  | "export"
  | "batch_commit";
export type SyncJobStatus =
  | "queued"
  | "running"
  | "paused"
  | "completed"
  | "failed";
export type ExternalProviderName =
  | "spotify"
  | "deezer"
  | "musicbrainz"
  | "lastfm"
  | "reccobeats"
  | "wikidata";

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          spotify_user_id: string | null;
          display_name: string | null;
          avatar_url: string | null;
          locale: LocaleCode;
          theme: ThemePreference;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          spotify_user_id?: string | null;
          display_name?: string | null;
          avatar_url?: string | null;
          locale?: LocaleCode;
          theme?: ThemePreference;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          spotify_user_id?: string | null;
          display_name?: string | null;
          avatar_url?: string | null;
          locale?: LocaleCode;
          theme?: ThemePreference;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      spotify_tokens: {
        Row: {
          user_id: string;
          access_token_enc: string;
          refresh_token_enc: string;
          expires_at: string;
          scope: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          access_token_enc: string;
          refresh_token_enc: string;
          expires_at: string;
          scope: string;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          access_token_enc?: string;
          refresh_token_enc?: string;
          expires_at?: string;
          scope?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_spotify_tokens_profile";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      playlists: {
        Row: {
          id: string;
          user_id: string;
          spotify_playlist_id: string;
          name: string;
          description: string | null;
          image_url: string | null;
          snapshot_id: string | null;
          track_count: number;
          is_owned: boolean;
          is_collaborative: boolean;
          excluded_from_auto: boolean;
          centroid_json: Json | null;
          variance_json: Json | null;
          semantic_priors_json: Json | null;
          dominant_scripts_json: Json | null;
          dominant_countries_json: Json | null;
          last_synced_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          spotify_playlist_id: string;
          name: string;
          description?: string | null;
          image_url?: string | null;
          snapshot_id?: string | null;
          track_count?: number;
          is_owned?: boolean;
          is_collaborative?: boolean;
          excluded_from_auto?: boolean;
          centroid_json?: Json | null;
          variance_json?: Json | null;
          semantic_priors_json?: Json | null;
          dominant_scripts_json?: Json | null;
          dominant_countries_json?: Json | null;
          last_synced_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          spotify_playlist_id?: string;
          name?: string;
          description?: string | null;
          image_url?: string | null;
          snapshot_id?: string | null;
          track_count?: number;
          is_owned?: boolean;
          is_collaborative?: boolean;
          excluded_from_auto?: boolean;
          centroid_json?: Json | null;
          variance_json?: Json | null;
          semantic_priors_json?: Json | null;
          dominant_scripts_json?: Json | null;
          dominant_countries_json?: Json | null;
          last_synced_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_playlists_profile";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      tracks_catalog: {
        Row: {
          spotify_track_id: string;
          isrc: string | null;
          title: string;
          title_norm: string;
          artists_json: Json;
          artist_norm: string;
          album_name: string | null;
          release_date: string | null;
          duration_ms: number | null;
          popularity: number | null;
          explicit: boolean;
          record_label: string | null;
          script_detected: DetectedScript;
          origin_country: string | null;
          primary_language: string | null;
          macro_genres_json: Json;
          micro_genres_json: Json;
          community_tags_json: Json;
          audio_features_json: Json | null;
          deezer_track_id: number | null;
          itunes_preview_url: string | null;
          enrichment_sources_json: Json;
          enrichment_status: EnrichmentStatus;
          enriched_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          spotify_track_id: string;
          isrc?: string | null;
          title: string;
          title_norm: string;
          artists_json?: Json;
          artist_norm: string;
          album_name?: string | null;
          release_date?: string | null;
          duration_ms?: number | null;
          popularity?: number | null;
          explicit?: boolean;
          record_label?: string | null;
          script_detected?: DetectedScript;
          origin_country?: string | null;
          primary_language?: string | null;
          macro_genres_json?: Json;
          micro_genres_json?: Json;
          community_tags_json?: Json;
          audio_features_json?: Json | null;
          deezer_track_id?: number | null;
          itunes_preview_url?: string | null;
          enrichment_sources_json?: Json;
          enrichment_status?: EnrichmentStatus;
          enriched_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          spotify_track_id?: string;
          isrc?: string | null;
          title?: string;
          title_norm?: string;
          artists_json?: Json;
          artist_norm?: string;
          album_name?: string | null;
          release_date?: string | null;
          duration_ms?: number | null;
          popularity?: number | null;
          explicit?: boolean;
          record_label?: string | null;
          script_detected?: DetectedScript;
          origin_country?: string | null;
          primary_language?: string | null;
          macro_genres_json?: Json;
          micro_genres_json?: Json;
          community_tags_json?: Json;
          audio_features_json?: Json | null;
          deezer_track_id?: number | null;
          itunes_preview_url?: string | null;
          enrichment_sources_json?: Json;
          enrichment_status?: EnrichmentStatus;
          enriched_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_library_items: {
        Row: {
          id: number;
          user_id: string;
          source_type: LibrarySourceType;
          playlist_id: string | null;
          spotify_track_id: string;
          added_by: string | null;
          added_at: string | null;
          position: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: never;
          user_id: string;
          source_type: LibrarySourceType;
          playlist_id?: string | null;
          spotify_track_id: string;
          added_by?: string | null;
          added_at?: string | null;
          position?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string;
          source_type?: LibrarySourceType;
          playlist_id?: string | null;
          spotify_track_id?: string;
          added_by?: string | null;
          added_at?: string | null;
          position?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_user_library_items_profile";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_user_library_items_playlist";
            columns: ["playlist_id"];
            isOneToOne: false;
            referencedRelation: "playlists";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_user_library_items_track";
            columns: ["spotify_track_id"];
            isOneToOne: false;
            referencedRelation: "tracks_catalog";
            referencedColumns: ["spotify_track_id"];
          },
        ];
      };
      mutation_batches: {
        Row: {
          id: string;
          user_id: string;
          status: MutationBatchStatus;
          operations_json: Json;
          snapshots_before_json: Json;
          summary_json: Json;
          created_at: string;
          applied_at: string | null;
          reverted_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          status?: MutationBatchStatus;
          operations_json?: Json;
          snapshots_before_json?: Json;
          summary_json?: Json;
          created_at?: string;
          applied_at?: string | null;
          reverted_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          status?: MutationBatchStatus;
          operations_json?: Json;
          snapshots_before_json?: Json;
          summary_json?: Json;
          created_at?: string;
          applied_at?: string | null;
          reverted_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "fk_mutation_batches_profile";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sync_jobs: {
        Row: {
          id: string;
          user_id: string;
          job_type: SyncJobType;
          status: SyncJobStatus;
          total_items: number;
          processed_items: number;
          cursor_offset: number;
          queue_position: number;
          heartbeat_at: string | null;
          error_message: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          job_type: SyncJobType;
          status?: SyncJobStatus;
          total_items?: number;
          processed_items?: number;
          cursor_offset?: number;
          queue_position?: number;
          heartbeat_at?: string | null;
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          job_type?: SyncJobType;
          status?: SyncJobStatus;
          total_items?: number;
          processed_items?: number;
          cursor_offset?: number;
          queue_position?: number;
          heartbeat_at?: string | null;
          error_message?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_sync_jobs_profile";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      api_rate_limits: {
        Row: {
          provider: ExternalProviderName;
          max_concurrent: number;
          active_workers: number;
          tokens_remaining: number | null;
          retry_after_at: string | null;
          updated_at: string;
        };
        Insert: {
          provider: ExternalProviderName;
          max_concurrent: number;
          active_workers?: number;
          tokens_remaining?: number | null;
          retry_after_at?: string | null;
          updated_at?: string;
        };
        Update: {
          provider?: ExternalProviderName;
          max_concurrent?: number;
          active_workers?: number;
          tokens_remaining?: number | null;
          retry_after_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      sleeve_claim_enrich_batch: {
        Args: { p_track_ids: string[]; p_limit?: number };
        Returns: { spotify_track_id: string }[];
      };
      sleeve_claim_sync_slot: {
        Args: { p_job_id: string };
        Returns: Json;
      };
      sleeve_release_sync_slot: {
        Args: { p_job_id: string; p_status: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
