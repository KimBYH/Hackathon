package com.example.coordi.user;

import com.example.coordi.common.AllowedValues;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.util.UUID;

public record UserRequest(
        @NotNull UUID deviceId,
        @NotNull @Pattern(regexp = AllowedValues.GENDER_REGEX) String gender,
        @Min(100) @Max(250) Integer heightCm
) {
}
