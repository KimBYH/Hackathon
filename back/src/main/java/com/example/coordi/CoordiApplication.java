package com.example.coordi;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class CoordiApplication {

	public static void main(String[] args) {
		SpringApplication.run(CoordiApplication.class, args);
	}

}
