<?php

namespace App\Services\Workflow;

use InvalidArgumentException;

class SsrfGuard
{
    /**
     * Validate an outbound URL to prevent SSRF attacks against internal services
     * (such as localhost:3001 whatsapp-service, localhost:8000, or cloud metadata IPs).
     */
    public function assertSafeUrl(string $url): void
    {
        $parts = parse_url($url);
        if (! is_array($parts)) {
            throw new InvalidArgumentException('Invalid URL format.');
        }

        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        if (! in_array($scheme, ['http', 'https'], true)) {
            throw new InvalidArgumentException('Only http and https URLs are permitted.');
        }

        $host = strtolower((string) ($parts['host'] ?? ''));
        if ($host === '') {
            throw new InvalidArgumentException('URL must contain a valid hostname.');
        }

        if (in_array($host, ['localhost', '127.0.0.1', '::1', '0.0.0.0'], true) || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
            throw new InvalidArgumentException("Access to internal host '{$host}' is blocked for security.");
        }

        $cleanHost = trim($host, '[]');
        if (filter_var($cleanHost, FILTER_VALIDATE_IP)) {
            $this->assertPublicIp($cleanHost, $host);

            return;
        }

        $ips = @gethostbynamel($host);
        if (is_array($ips)) {
            foreach ($ips as $ip) {
                $this->assertPublicIp($ip, $host);
            }
        }
    }

    protected function assertPublicIp(string $ip, string $host): void
    {
        $isPublic = filter_var(
            $ip,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
        );

        if ($isPublic === false) {
            throw new InvalidArgumentException("Outbound requests to private/reserved IP ({$ip} for {$host}) are blocked.");
        }
    }
}
