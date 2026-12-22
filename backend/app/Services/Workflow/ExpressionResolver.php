<?php

namespace App\Services\Workflow;

class ExpressionResolver
{
    /**
     * Recursively resolve {{path.to.value}} placeholders in strings and arrays.
     */
    public function resolve(mixed $value, array $context): mixed
    {
        if (is_array($value)) {
            $resolved = [];
            foreach ($value as $k => $v) {
                $resolved[$k] = $this->resolve($v, $context);
            }

            return $resolved;
        }

        if (! is_string($value) || ! str_contains($value, '{{')) {
            return $value;
        }

        $trimmed = trim($value);
        if (preg_match('/^\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}$/', $trimmed, $exactMatch)) {
            $found = $this->lookup($exactMatch[1], $context);

            return $found ?? '';
        }

        return preg_replace_callback('/\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/', function (array $matches) use ($context) {
            $found = $this->lookup($matches[1], $context);
            if ($found === null) {
                return '';
            }
            if (is_scalar($found)) {
                return (string) $found;
            }

            return json_encode($found, JSON_UNESCAPED_UNICODE) ?: '';
        }, $value) ?? $value;
    }

    public function lookup(string $path, array $context): mixed
    {
        $segments = explode('.', $path);
        $current = $context;

        foreach ($segments as $segment) {
            if (is_array($current) && array_key_exists($segment, $current)) {
                $current = $current[$segment];
            } else {
                return null;
            }
        }

        return $current;
    }
}
