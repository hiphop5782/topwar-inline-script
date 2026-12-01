package com.hacademy.datahub.error;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

@ResponseStatus(HttpStatus.BAD_REQUEST)
public class InvalidServerListException extends RuntimeException {
	private static final long serialVersionUID = 1L;

	public InvalidServerListException(String message) {
        super(message);
    }
}