local previousKey = KEYS[1]
local currentKey = KEYS[2]

local previousCount = tonumber(redis.call("GET", previousKey) or "0")
local currentCount = tonumber(redis.call("GET", currentKey) or "0")

local previousWindowWeight = tonumber(ARGV[1])
local maxRequests = tonumber(ARGV[2])
local ttl = tonumber(ARGV[3])

local estimatedCount =
    previousCount * previousWindowWeight + currentCount + 1

if estimatedCount > maxRequests then
    return 0
end

redis.call("INCR", currentKey)
redis.call("EXPIRE", currentKey, ttl, "NX")

return 1