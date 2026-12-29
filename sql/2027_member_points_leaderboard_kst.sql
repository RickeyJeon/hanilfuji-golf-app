-- Reviewed for 2027 rollover. Apply separately after approval; this file is not run by Vercel.
-- The event's calendar year in this app is Asia/Seoul, not UTC.
CREATE OR REPLACE VIEW public.member_points_leaderboard
WITH (security_invoker = true)
AS
SELECT
  s.member_id,
  EXTRACT(YEAR FROM e.starts_at AT TIME ZONE 'Asia/Seoul')::integer AS score_year,
  count(*) AS played_events,
  sum(s.points_awarded) AS total_points,
  avg(s.gross_score)::numeric(8,2) AS avg_gross_score,
  avg(s.net_score)::numeric(8,2) AS avg_net_score
FROM public.event_scorecards AS s
JOIN public.club_events AS e ON e.id = s.event_id
WHERE e.event_status = 'completed'
GROUP BY
  s.member_id,
  EXTRACT(YEAR FROM e.starts_at AT TIME ZONE 'Asia/Seoul')::integer;
