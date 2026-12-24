WITH requested AS (
  SELECT floor(extract(epoch FROM now()))::bigint AS start_at,
         floor(extract(epoch FROM now()))::bigint + 3600 AS end_at
)
SELECT s.code, z.name AS zone, z.rate_cents
FROM spaces s JOIN zones z ON z.id=s.zone_id CROSS JOIN requested
WHERE s.enabled=1
  AND NOT EXISTS (
    SELECT 1 FROM reservations r
    WHERE r.space_id=s.id AND r.status IN ('reserved','active','paid')
      AND r.starts<requested.end_at AND requested.start_at<r.ends
  )
  AND NOT EXISTS (
    SELECT 1 FROM reservations r
    WHERE r.space_id=s.id AND r.status IN ('active','paid') AND r.ends<=requested.start_at
  )
ORDER BY z.name,s.code;

SELECT r.id,u.name,v.plate,s.code,r.status,p.amount_cents
FROM reservations r
JOIN vehicles v ON v.id=r.vehicle_id
JOIN users u ON u.id=v.user_id
JOIN spaces s ON s.id=r.space_id
LEFT JOIN payments p ON p.reservation_id=r.id
ORDER BY r.id DESC;

SELECT z.name,COUNT(p.id) AS payments,COALESCE(SUM(p.amount_cents),0) AS revenue_cents
FROM zones z LEFT JOIN spaces s ON s.zone_id=z.id
LEFT JOIN reservations r ON r.space_id=s.id
LEFT JOIN payments p ON p.reservation_id=r.id
GROUP BY z.id,z.name ORDER BY revenue_cents DESC;

SELECT z.name,COUNT(s.id) AS enabled_spaces,
 SUM(CASE WHEN EXISTS (SELECT 1 FROM reservations r
      WHERE r.space_id=s.id AND r.status IN ('active','paid')) THEN 1 ELSE 0 END) AS occupied
FROM zones z LEFT JOIN spaces s ON s.zone_id=z.id AND s.enabled=1
GROUP BY z.id,z.name;

SELECT u.id,u.name,COUNT(v.id) AS vehicles
FROM users u LEFT JOIN vehicles v ON v.user_id=u.id
GROUP BY u.id,u.name
HAVING COUNT(v.id) > (
 SELECT AVG(n) FROM (SELECT COUNT(v2.id) AS n FROM users u2
 LEFT JOIN vehicles v2 ON v2.user_id=u2.id GROUP BY u2.id)
);
