package com.hacademy.datahub.filter;

import java.io.IOException;
import java.time.Duration;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.WebUtils;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class CountryCookieFilter extends OncePerRequestFilter {
	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {

		String country = resolveCountry(request);

		Cookie existingCookie = WebUtils.getCookie(request, "pg_country");

		if (existingCookie == null || !country.equals(existingCookie.getValue())) {
			ResponseCookie cookie = ResponseCookie.from("pg_country", country).domain(".progamer.info").path("/")
					.maxAge(Duration.ofDays(1)).secure(true).httpOnly(false).sameSite("Lax").build();

			response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
		}

		filterChain.doFilter(request, response);
	}

	private String resolveCountry(HttpServletRequest request) {
		String cloudflareCountry = request.getHeader("CF-IPCountry");

		if (cloudflareCountry != null && cloudflareCountry.matches("[A-Z]{2}")) {
			return cloudflareCountry;
		}

		return "XX";
	}
}
